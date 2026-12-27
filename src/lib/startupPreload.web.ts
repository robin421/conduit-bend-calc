/** Web 端：设置在后台读取，不挡首屏；首屏路由由地址决定。 */

import { loadBendTabOrderState } from './bendTabOrderStore';
import { loadUnitSystem } from './unitStore';

export const GATE_NAVIGATION_ON_PRELOAD = false;

export async function preloadStartupState(): Promise<void> {
  await Promise.allSettled([loadUnitSystem(), loadBendTabOrderState()]);
}

export function takeStartupCalcRoute(): 'CalcHome' {
  return 'CalcHome';
}
