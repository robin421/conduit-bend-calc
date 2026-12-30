import { Platform } from 'react-native';

import type { FirstRunPaywallOpener } from '../lib/inAppReview';
import type { CalcStackParamList } from './calcStack';
import { canInterruptWithPaywall, type StateLike } from './paywallHost';

/**
 * 从“设置”“历史”等标签打开付费页。计算栈里的页面直接 navigate('Paywall') 即可，
 * 手机端会自动交给最外层处理。
 */
export function openPaywallFromTab(navigation: unknown, params: CalcStackParamList['Paywall']): void {
  const { navigate } = navigation as { navigate: (name: string, params?: object) => void };
  if (Platform.OS === 'web') navigate('CalcHome', { screen: 'Paywall', params });
  else navigate('Paywall', params);
}

/** 通行证到期后再买，或没到期时升级买断：买完回到原来的页面，不另开任务。 */
export function openPassPaywall(navigation: unknown, entryPoint: 'pass_expired' | 'pass_upgrade'): void {
  openPaywallFromTab(navigation, { triggerSource: entryPoint, entryPoint, intent: { kind: 'calibration' } });
}

interface NavigationNode {
  getParent: () => NavigationNode | undefined;
  getState: () => StateLike;
}

/**
 * 新用户首次付费页的打开方式。切换弯形会换掉发起的那块屏幕，
 * 所以先找到最外层导航，等真正要打开时再看当前停在哪一页。
 */
export function firstRunPaywallOpener(navigation: unknown): FirstRunPaywallOpener {
  let root = navigation as NavigationNode;
  for (let parent = root.getParent(); parent; parent = root.getParent()) root = parent;
  return {
    canOpen: () => canInterruptWithPaywall(root.getState()),
    open: () => openPaywallFromTab(root, {
      triggerSource: 'first_run',
      entryPoint: 'first_run',
      intent: { kind: 'calibration' },
    }),
  };
}
