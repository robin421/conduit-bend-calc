/**
 * 买断首发价：US$4.99 卖到 2027-01-31，2 月 1 日起涨到 US$9.99。
 *
 * 这是对用户的承诺：当天必须在 Play Console 把所有标价 US$4.99 的国家一起改成 US$9.99。
 * 日期同时写在 `paywall.launchPrice` 的英文和西语文案里，要改就一起改。
 */
import type { PlanAmount } from './proPass.ts';

const LAUNCH_PRICE_MICROS = 4_990_000;
/** 按用户本地日期算，2 月 1 日零点起不再显示。 */
const RISES_AT = new Date(2027, 1, 1).getTime();

/**
 * 涨价后的价格文字，写法和商店价格一致（`US$4.99` → `US$9.99`）。
 * 价格不是 4.99 美元时为 null，所以商店涨价后提示会自己消失。
 */
export function priceAfterLaunch(lifetime: PlanAmount | null): string | null {
  if (lifetime?.currency !== 'USD' || lifetime.priceMicros !== LAUNCH_PRICE_MICROS) return null;
  const text = lifetime.localizedPrice?.trim() ?? '';
  return /4[.,]99(?!\d)/.test(text) ? text.replace(/4([.,]99)(?!\d)/, (_, cents: string) => `9${cents}`) : null;
}

export function isLaunchPriceActive(now: number): boolean {
  return now < RISES_AT;
}
