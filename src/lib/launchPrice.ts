import type { PlanAmount } from './proPass.ts';

/** 涨价预告已停用。保留兼容导出供旧调用安全迁移。 */
export function priceAfterLaunch(_lifetime: PlanAmount | null): null { return null; }

export function isLaunchPriceActive(_now: number): boolean { return false; }
