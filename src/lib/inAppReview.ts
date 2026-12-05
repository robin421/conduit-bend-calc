import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { useCallback, useEffect, useRef } from 'react';
import { AppState, InteractionManager, Keyboard, Linking, Platform } from 'react-native';

import { GOOGLE_PLAY_URL } from './homeContent';
import { getCurrentProState } from './proStore';
import { createReviewCoordinator } from './reviewCoordinator';
import { trackGrowthEvent } from './growth';

const coordinator = createReviewCoordinator(AsyncStorage, {
  isAvailable: () => Platform.OS === 'android' ? StoreReview.isAvailableAsync() : Promise.resolve(false),
  request: () => StoreReview.requestReview(),
}, { onEvent: trackGrowthEvent });
let suspended = false;
let activeBlockingModals = 0;

export function suspendReviewForSession(): void { suspended = true; }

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
  return Platform.OS === 'android' ? coordinator.initialize() : Promise.resolve();
}

export function requestReviewWhenIdle(
  isIdle: () => boolean,
  source = 'calculator_home',
): Promise<unknown> {
  return Platform.OS === 'android'
    ? coordinator.requestWhenIdle(() => !suspended && activeBlockingModals === 0 && isIdle(), source)
    : Promise.resolve();
}

/**
 * v2.0+ 工作台安全空闲评分触发：
 * 在切弯形 Tab、切底部主 Tab 或复制结果 1.2s 后检查，确保前台活跃、无键盘、无弹窗、非支付态。
 */
export function scheduleWorkbenchReviewCheck(
  source: 'workbench_switch' | 'tab_idle' | 'copy_result',
  delayMs = 350,
): void {
  if (Platform.OS !== 'android') return;
  setTimeout(() => {
    InteractionManager.runAfterInteractions(() => {
      void requestReviewWhenIdle(
        () =>
          AppState.currentState === 'active' &&
          !Keyboard.isVisible() &&
          getCurrentProState().phase === 'idle',
        source,
      );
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
      if (Platform.OS === 'android') void coordinator.noteCalculation(signature, feasibilityStatus).catch(() => undefined);
    }, 900);
    return () => clearTimeout(timer);
  }, [signature, feasibilityStatus]);
  const mark = useCallback(() => { dirty.current = true; }, []);
  const reset = useCallback(() => { dirty.current = false; }, []);
  return Object.assign(mark, { reset });
}
