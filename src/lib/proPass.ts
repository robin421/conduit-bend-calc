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
  /** 商店给的价格文字，例如 `US$3.99`。 */
  localizedPrice?: string;
}

export interface PlanComparison {
  /** 买断比 30 天通行证多付的金额，沿用商店的币种与格式。 */
  lifetimeExtra: string;
}

/** 保留商店价格的货币前后缀和小数格式。无法核实格式时不展示差额。 */
export function comparePlans(lifetime: PlanAmount | null, pass: PlanAmount | null): PlanComparison | null {
  const full = lifetime?.priceMicros ?? 0;
  const month = pass?.priceMicros ?? 0;
  if (!Number.isSafeInteger(full) || !Number.isSafeInteger(month) || full <= month || month <= 0 ||
      !lifetime?.currency || lifetime.currency !== pass?.currency) return null;
  // 两档的显示价都必须与各自的微单位数一致，且使用相同的本地货币格式。
  const text = lifetime.localizedPrice?.trim() ?? '';
  const token = /\d(?:[\d.,'’\s]*\d)?/.exec(text);
  if (!token) return null;
  const digits = token[0].replace(/\D/g, '');
  const decimals = [0, 1, 2, 3].find((places) => Number(digits) * 10 ** (6 - places) === full);
  if (decimals === undefined) return null;
  const scale = 10 ** (6 - decimals);
  const difference = full - month;
  if (difference % scale !== 0) return null;
  const amount = String(difference / scale).padStart(decimals + 1, '0');
  const integer = decimals ? amount.slice(0, -decimals) : amount;
  const fractional = decimals ? amount.slice(-decimals) : '';
  const decimalMark = decimals ? token[0].at(-(decimals + 1)) ?? '.' : '';
  if (decimals && !/[.,]/.test(decimalMark)) return null;
  const originalWhole = decimals ? token[0].slice(0, -(decimals + 1)) : token[0];
  const group = /[^\d]/.exec(originalWhole)?.[0];
  const format = (whole: string, fraction: string) => {
    const grouped = group ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, group) : whole;
    const formatted = grouped + (decimals ? decimalMark + fraction : '');
    return text.slice(0, token.index) + formatted + text.slice(token.index + token[0].length);
  };
  const passDigits = String(month / scale).padStart(decimals + 1, '0');
  const passPrice = decimals ? format(passDigits.slice(0, -decimals), passDigits.slice(-decimals)) : format(passDigits, '');
  if (passPrice !== pass?.localizedPrice?.trim()) return null;
  return { lifetimeExtra: format(integer, fractional) };
}
