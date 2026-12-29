import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { useCallback, useEffect, useRef } from 'react';
import { AppState, InteractionManager, Keyboard, Linking, Platform } from 'react-native';

import { createFirstRunPaywallGate, REVIEW_QUIET_AFTER_PAYWALL_MS } from './firstRunPaywall';
import { getCachedHistory, type HistoryEntry } from './history';
import { GOOGLE_PLAY_URL } from './homeContent';
import { getCurrentProState } from './proStore';
import { createReviewCoordinator } from './reviewCoordinator';
import { trackGrowthEvent } from './growth';

const coordinator = createReviewCoordinator(AsyncStorage, {
  isAvailable: () => Platform.OS === 'android' ? StoreReview.isAvailableAsync() : Promise.resolve(false),
  request: () => StoreReview.requestReview(),
}, { onEvent: trackGrowthEvent });
const firstRunPaywall = createFirstRunPaywallGate(AsyncStorage);
let suspended = false;
let activeBlockingModals = 0;

/** 自动付费页的打开方式，由切换标签的地方提供。 */
export interface FirstRunPaywallOpener {
  /** 仍停在普通标签页上，没有别的提示。 */
  canOpen: () => boolean;
  open: () => void;
}

/** 用户自己打开付费页后，本次启动不再请求评分；自动弹出的那一次不算。 */
export function notePaywallOpened(automatic: boolean): void {
  firstRunPaywall.markSeen();
  if (!automatic) suspended = true;
}

/** 自动付费页关闭：没买的用户过一会儿、再算出新结果后才可能看到评分卡。 */
export function noteAutomaticPaywallClosed(): void {
  void coordinator.holdFor(REVIEW_QUIET_AFTER_PAYWALL_MS);
}

/** 首次付费页顶部要展示的结果：本次启动里用户最新的有效弯管结果。 */
export function getFirstRunResult(): HistoryEntry | null {
  const history = getCachedHistory() ?? [];
  return history[firstRunPaywall.latestResultIndex(history.map((entry) => entry.signature))] ?? null;
}

function firstRunDecision(canOpen: boolean) {
  const pro = getCurrentProState();
  return firstRunPaywall.decide({
    access: pro.access,
    pendingPurchase: pro.pendingPurchase,
    hasStorePrice: Boolean(pro.productPrice),
    reviewAttempted: coordinator.attemptedThisSession(),
    historySignatures: (getCachedHistory() ?? []).map((entry) => entry.signature),
    canOpen,
  });
}

/** 当分数键盘、弯管器底盘、全屏图解或排序底盘打开时，禁止自动弹出评分卡打扰用户。 */
export function useReviewModalGuard(isOpen: boolean): void {
  useEffect(() => {
    if (!isOpen) return;
    activeBlockingModals += 1;
    return () => {
      activeBlockingModals = Math.max(0, activeBlockingModals - 1);
    };
  }, [isOpen]);
}

/** 首次打开即记录起点；评分请求等待用户完成任务并处于非输入空闲态时触发。 */
export function initInAppReview(): Promise<unknown> {
  return Platform.OS === 'android'
    ? firstRunPaywall.initialize().then(() => coordinator.initialize())
    : Promise.resolve();
}

export function requestReviewWhenIdle(
  isIdle: () => boolean,
  source = 'calculator_home',
): Promise<unknown> {
  return Platform.OS === 'android'
    ? coordinator.requestWhenIdle(
        () => !suspended && activeBlockingModals === 0 && firstRunDecision(false) !== 'wait' && isIdle(),
        source,
      )
    : Promise.resolve();
}

/**
 * v2.0+ 工作台安全空闲评分触发：
 * 在切弯形 Tab、切底部主 Tab 或复制结果 1.2s 后检查，确保前台活跃、无键盘、无弹窗、非支付态。
 * 切换标签时传入 firstRun：新用户先看一次付费页，这一次就不请求评分，两者不会同时出现。
 */
export function scheduleWorkbenchReviewCheck(
  source: 'workbench_switch' | 'tab_idle' | 'copy_result',
  delayMs = 350,
  firstRun?: FirstRunPaywallOpener,
): void {
  if (Platform.OS !== 'android') return;
  setTimeout(() => {
    InteractionManager.runAfterInteractions(() => {
      const isIdle = () =>
        AppState.currentState === 'active' &&
        !Keyboard.isVisible() &&
        getCurrentProState().phase === 'idle';
      if (
        firstRun &&
        activeBlockingModals === 0 &&
        isIdle() &&
        firstRunDecision(firstRun.canOpen()) === 'paywall'
      ) {
        firstRunPaywall.markSeen();
        firstRun.open();
        return;
      }
      void requestReviewWhenIdle(isIdle, source);
    });
  }, delayMs);
}

/** 手动入口直接打开商店，不调用可能被限额的原生评分卡。 */
export async function openPlayStoreListing(source = 'manual'): Promise<boolean> {
  try {
    await Linking.openURL(GOOGLE_PLAY_URL);
    trackGrowthEvent('review_store_open', { source });
    return true;
  } catch { return false; }
}

/** 只有用户主动编辑后产生的稳定结果才计数；挂载、回填、单位切换不会计数。 */
export function useReviewOnSuccessfulCalc(
  signature: string | null,
  feasibilityStatus: string | null | undefined,
): (() => void) & { reset(): void } {
  const dirty = useRef(false);
  useEffect(() => {
    if (!signature) { dirty.current = false; return; }
    if (!signature || !dirty.current || feasibilityStatus === 'impossible') return;
    const timer = setTimeout(() => {
      dirty.current = false;
      firstRunPaywall.noteValidResult(signature);
      if (Platform.OS === 'android') void coordinator.noteCalculation(signature, feasibilityStatus).catch(() => undefined);
    }, 900);
    return () => clearTimeout(timer);
  }, [signature, feasibilityStatus]);
  const mark = useCallback(() => { dirty.current = true; }, []);
  const reset = useCallback(() => { dirty.current = false; }, []);
  return Object.assign(mark, { reset });
}
