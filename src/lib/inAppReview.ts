import * as StoreReview from 'expo-store-review';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { AppState, InteractionManager, Keyboard, Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { GOOGLE_PLAY_URL } from './homeContent';
import { getCurrentProState } from './proStore';
import { proHintGate } from './proHintState';
import { createReviewCoordinator, reviewSignature } from './reviewCoordinator';
import { trackGrowthEvent } from './growth';
import { isNewProSession } from './firstRunPaywall';

const coordinator = createReviewCoordinator(AsyncStorage, {
  isAvailable: () => Platform.OS === 'android' ? StoreReview.isAvailableAsync() : Promise.resolve(false),
  request: () => StoreReview.requestReview(),
}, { onEvent: trackGrowthEvent });

let suspended = false;
let activeBlockingModals = 0;
let session = 0;
let initialized: Promise<unknown> | null = null;
let backgroundAt: number | null = null;
let pendingCheck = 0;

/** 打开付费页或通行证到期说明后，本次会话停止评分和主动介绍。 */
export function suspendSessionPrompts(): void {
  suspended = true;
  pendingCheck += 1;
  proHintGate.notePaywallOpened();
}

function updateHintBlockers() {
  proHintGate.setBlocked(activeBlockingModals > 0 || Keyboard.isVisible() || AppState.currentState !== 'active');
}

export function useReviewModalGuard(isOpen: boolean): void {
  useEffect(() => {
    if (!isOpen) return;
    activeBlockingModals += 1;
    updateHintBlockers();
    pendingCheck += 1;
    return () => { activeBlockingModals = Math.max(0, activeBlockingModals - 1); updateHintBlockers(); };
  }, [isOpen]);
}

/** 冷启动或后台超过 30 分钟后返回视为新会话。 */
export function initInAppReview(): Promise<unknown> {
  if (Platform.OS !== 'android') return Promise.resolve();
  if (!initialized) {
    updateHintBlockers();
    Keyboard.addListener('keyboardDidShow', updateHintBlockers);
    Keyboard.addListener('keyboardDidHide', updateHintBlockers);
    AppState.addEventListener('change', (next) => {
      if (next === 'background') {
        backgroundAt = Date.now();
        pendingCheck += 1;
      } else if (next === 'active' && backgroundAt !== null) {
        const elapsed = Date.now() - backgroundAt;
        backgroundAt = null;
        if (isNewProSession(elapsed)) {
          session += 1;
          pendingCheck += 1;
          suspended = false;
          coordinator.beginSession();
          proHintGate.beginSession();
        }
      }
      updateHintBlockers();
    });
    initialized = Promise.all([proHintGate.initialize(), coordinator.initialize()]);
  }
  return initialized;
}

export async function requestReviewWhenIdle(
  isIdle: () => boolean,
  source = 'calculator_home',
): Promise<unknown> {
  if (Platform.OS !== 'android') return;
  const requestedSession = session;
  const safe = () => requestedSession === session && !suspended && activeBlockingModals === 0
    && AppState.currentState === 'active' && !Keyboard.isVisible()
    && getCurrentProState().entitlementLoaded && proHintGate.canReview()
    && getCurrentProState().phase === 'idle' && !getCurrentProState().pendingPurchase && isIdle();
  await initInAppReview();
  const result = await coordinator.requestWhenIdle(safe, source);
  if (requestedSession === session && (result === 'attempted' || result === 'unavailable' || result === 'failed')) {
    proHintGate.noteReviewAttempt();
  }
  return result;
}

/** 标签切换和复制只安排评分检查，不打开付费页。 */
export function scheduleWorkbenchReviewCheck(
  source: 'workbench_switch' | 'tab_idle' | 'copy_result',
  delayMs = 350,
): void {
  if (Platform.OS !== 'android') return;
  const check = ++pendingCheck;
  const requestedSession = session;
  setTimeout(() => {
    InteractionManager.runAfterInteractions(() => {
      const isIdle = () => check === pendingCheck && requestedSession === session;
      if (isIdle()) void requestReviewWhenIdle(isIdle, source);
    });
  }, delayMs);
}

export async function openPlayStoreListing(source = 'manual'): Promise<boolean> {
  try {
    await Linking.openURL(GOOGLE_PLAY_URL);
    trackGrowthEvent('review_store_open', { source });
    return true;
  } catch { return false; }
}

/** 只记录用户编辑后的稳定有效结果，回填和单位切换不计入。 */
export function useReviewOnSuccessfulCalc(
  signature: string | null,
  feasibilityStatus: string | null | undefined,
): (() => void) & { reset(): void } {
  const dirty = useRef(false);
  const [editVersion, revise] = useReducer((value: number) => value + 1, 0);
  useEffect(() => {
    if (!signature) { dirty.current = false; return; }
    if (!dirty.current || feasibilityStatus === 'impossible') return;
    const requestedSession = session;
    const timer = setTimeout(() => {
      if (!dirty.current || requestedSession !== session || AppState.currentState !== 'active') return;
      dirty.current = false;
      if (Platform.OS !== 'android') return;
      const key = reviewSignature(signature);
      void initInAppReview().then(() => {
        if (requestedSession !== session) return false;
        return coordinator.noteCalculation(key, feasibilityStatus);
      }).then((recorded) => {
        if (recorded && requestedSession === session) proHintGate.noteCalculation(key);
      }).catch(() => undefined);
    }, 900);
    return () => clearTimeout(timer);
  }, [signature, feasibilityStatus, editVersion]);
  const mark = useCallback(() => { dirty.current = true; revise(); }, []);
  const reset = useCallback(() => { dirty.current = false; revise(); }, []);
  return Object.assign(mark, { reset });
}
