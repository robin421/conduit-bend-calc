import { Platform } from 'react-native';

import type { CalcStackParamList } from './calcStack';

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
