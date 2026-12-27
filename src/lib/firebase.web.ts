/**
 * Firebase Analytics + Crashlytics 的 Web 端实现：
 *
 * Metro 在 web 平台解析 ./firebase 时优先选用本文件，确保原生 Firebase SDK
 * 不进入 web bundle；同时将核心计算、单位切换与付费墙事件同步上报至 Amplitude（纯 HTTP，零原生依赖）。
 */

import { logAmplitudeEvent, trackAmplitudeActivationIfNeeded } from './amplitude';
import { CONDUIT_SIZE_NOT_SELECTED } from './conduitSize';
import { normalizeToolName, type CalculatorSlug } from './analytics.ts';
import type { ProPaywallViewedParams, UnitSystemSlug } from './firebase.ts';
import type { GrowthEvent, GrowthEventParams } from './growthEvents';
import { useEffect } from 'react';
import { useDebouncedCalculationCompleted } from './useDebouncedCalculationCompleted';

export type { ProPaywallViewedParams, UnitSystemSlug };

export function initFirebase(): void {}

export function logFirebaseScreenView(_screenName: string): void {}

export function logFirebaseCalculationCompleted(
  bendType: CalculatorSlug,
  options?: { unitSystem?: 'imperial' | 'metric'; unitMode?: UnitSystemSlug; conduitSize?: string },
): void {
  const unitSystem = options?.unitSystem ?? (options?.unitMode === 'metric' ? 'metric' : 'imperial');
  const unitMode: UnitSystemSlug = options?.unitMode ?? (unitSystem === 'metric' ? 'metric' : 'fractional');
  const toolName = normalizeToolName(bendType);
  const props = {
    calculator: bendType,
    bend_type: bendType,
    tool_name: toolName,
    conduit_size: options?.conduitSize ?? CONDUIT_SIZE_NOT_SELECTED,
    unit_system: unitSystem,
    unit_mode: unitMode,
    platform: 'web',
    source: 'calculator_screen',
  };
  logAmplitudeEvent('calculation_completed', props);
  trackAmplitudeActivationIfNeeded(props);
}

export function logFirebaseUnitSystemChanged(
  from: UnitSystemSlug,
  to: UnitSystemSlug,
): void {
  logAmplitudeEvent('unit_system_changed', { from, to });
}

export function logFirebaseProPaywallViewed(
  triggerSource = 'direct',
  extra?: ProPaywallViewedParams,
): void {
  logAmplitudeEvent('pro_paywall_viewed', {
    trigger_source: triggerSource,
    ...(extra?.entry_point ? { entry_point: extra.entry_point } : {}),
    ...(extra?.scene ? { scene: extra.scene } : {}),
    ...(extra?.sku_status ? { sku_status: extra.sku_status } : {}),
    ...(extra?.price_loaded !== undefined ? { price_loaded: extra.price_loaded } : {}),
    ...(extra?.has_personal_data !== undefined ? { has_personal_data: extra.has_personal_data } : {}),
    ...(extra?.has_hidden_history !== undefined ? { has_hidden_history: extra.has_hidden_history } : {}),
  });
}

export function logFirebaseGrowthEvent(_name: GrowthEvent, _params: GrowthEventParams): void {}

export function useFirebaseCalculationCompleted(
  bendType: CalculatorSlug,
  signature: string | null,
  options?: { unitSystem?: 'imperial' | 'metric'; unitMode?: UnitSystemSlug; conduitSize?: string },
): void {
  const unitSystem = options?.unitSystem ?? (options?.unitMode === 'metric' ? 'metric' : 'imperial');
  // calculator_open 也进 Amplitude：原生端 analytics.trackEvent 只走 gtag（no-op），
  // 否则拿不到「打开 → 计算完成」漏斗。
  useEffect(() => {
    logAmplitudeEvent('calculator_open', {
      bend_type: bendType,
      tool_name: normalizeToolName(bendType),
      platform: 'web',
    });
  }, [bendType]);
  useDebouncedCalculationCompleted(
    bendType,
    signature,
    unitSystem,
    (type, opts) => logFirebaseCalculationCompleted(type, { ...opts, conduitSize: options?.conduitSize }),
    options?.unitMode,
  );
}
