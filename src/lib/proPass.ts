/**
 * 30 天通行证的纯逻辑：到期计算、本地缓存解析，以及和买断价的对比。
 *
 * 通行证是普通的一次性商品，不自动续费。商店只记录购买时间，
 * 到期时间由购买时间推出，所以重装后恢复购买仍然准确。
 */

/** 通行证 SKU（Google Play 一次性商品，需在控制台创建）。 */
export const PRO_PASS_SKU = 'cbc_pro_30d';
export const PRO_PASS_STORAGE_KEY = '@cbc:pro-pass-v1';
export const PRO_PASS_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export function passExpiresAt(purchasedAt: number): number {
  return purchasedAt + PRO_PASS_DAYS * DAY_MS;
}

export function isPassActive(purchasedAt: number | null, now: number): boolean {
  return purchasedAt !== null && now < passExpiresAt(purchasedAt);
}

/** 剩余天数，不足一天按一天算；已到期为 0。 */
export function passDaysLeft(expiresAt: number, now: number): number {
  return Math.max(0, Math.ceil((expiresAt - now) / DAY_MS));
}

function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** 商店给的购买时间；缺失或异常时为 null。 */
export function normalizePurchaseTime(value: unknown): number | null {
  return isTimestamp(value) ? value : null;
}

export function serializeProPass(purchasedAt: number): string {
  return JSON.stringify({ purchasedAt });
}

/** 空值或损坏一律当作没有买过，由商店查询兜底。 */
export function parseProPass(raw: string | null): number | null {
  try {
    const value = JSON.parse(raw ?? 'null') as { purchasedAt?: unknown } | null;
    return normalizePurchaseTime(value?.purchasedAt);
  } catch {
    return null;
  }
}

export interface PlanAmount {
  /** 百万分之一货币单位，来自商店。 */
  priceMicros?: number;
  currency?: string;
}

export interface PlanComparison {
  /** 买断价不到这么多张通行证的钱；太多或没有优势时为 null。 */
  passesToMatch: number | null;
  /** 相比买 12 张通行证省下的百分比（向下取整）；没有优势时为 null。 */
  yearlySavingsPercent: number | null;
}

const MAX_PASSES_WORTH_SAYING = 6;

/** 对比只用商店此刻的真实价格；价格不全或币种不同就不比。 */
export function comparePlans(lifetime: PlanAmount | null, pass: PlanAmount | null): PlanComparison | null {
  const full = lifetime?.priceMicros ?? 0;
  const month = pass?.priceMicros ?? 0;
  if (!(full > 0) || !(month > 0) || !lifetime?.currency || lifetime.currency !== pass?.currency) return null;
  // “不到 N 张”必须严格成立，刚好整数倍时要说下一个数。
  const passes = Math.floor(full / month) + 1;
  const savings = Math.floor((1 - full / (month * 12)) * 100);
  return {
    passesToMatch: full > month && passes <= MAX_PASSES_WORTH_SAYING ? passes : null,
    yearlySavingsPercent: savings > 0 ? savings : null,
  };
}
