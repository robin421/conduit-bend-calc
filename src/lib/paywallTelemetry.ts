import type { GrowthEventParams } from './growthEvents.ts';
import { PRO_SKU, resolveDisplayPrice, type ProAccess, type SkuAvailability } from './iap.ts';
import type { ProEntryPoint, ProScene, PurchasePhase } from './proFlow.ts';

/** 付费流程每个事件都带的来源属性；`source` 是旧字段，保留并同时带 `trigger_source`。 */
export function paywallContextParams(params: {
  source: string;
  scene: ProScene;
  entryPoint: ProEntryPoint;
}): { source: string; trigger_source: string; scene: ProScene; entry_point: ProEntryPoint } {
  return {
    source: params.source,
    trigger_source: params.source,
    scene: params.scene,
    entry_point: params.entryPoint,
  };
}

export type PaywallDismissMethod = 'button' | 'back';
/** open = 打开付费页；retry = 用户点重试；auto_retry = 自动重试拿到价格或已用完次数。 */
export type PaywallPriceAction = 'open' | 'retry' | 'auto_retry';

export interface PaywallSkuSnapshot {
  initialized: boolean;
  phase: PurchasePhase;
  skuAvailability: SkuAvailability;
  productPrice: string | null;
}

export function isPaywallSkuPending(snapshot: PaywallSkuSnapshot): boolean {
  return (
    !snapshot.initialized ||
    snapshot.phase === 'loading' ||
    snapshot.skuAvailability === 'unknown' ||
    !snapshot.productPrice
  );
}

export function isPaywallSkuResolved(snapshot: PaywallSkuSnapshot): boolean {
  return (
    snapshot.initialized &&
    snapshot.phase !== 'loading' &&
    (snapshot.skuAvailability === 'available' || snapshot.skuAvailability === 'unavailable')
  );
}

/**
 * 首次加载完毕且价格/SKU 状态就绪（从 loading/unknown 变为 available/unavailable）时返回 true。
 */
export function shouldEmitPaywallSkuLoaded(params: {
  alreadyReported: boolean;
  sawPendingOrUnknown: boolean;
  snapshot: PaywallSkuSnapshot;
}): boolean {
  if (params.alreadyReported || !params.sawPendingOrUnknown) {
    return false;
  }
  return isPaywallSkuResolved(params.snapshot);
}

/**
 * 决定是否上报 pro_paywall_dismissed：未解锁且本次进入付费墙尚未上报过 dismiss。
 */
export function shouldEmitPaywallDismiss(params: {
  alreadyDismissed: boolean;
  access: ProAccess;
}): boolean {
  return !params.alreadyDismissed && params.access !== 'unlocked';
}

export function buildPaywallViewedExtra(params: {
  scene: ProScene;
  skuAvailability: SkuAvailability;
  productPrice: string | null;
  hasPersonalData?: boolean;
  hasHiddenHistory?: boolean;
}): {
  scene: ProScene;
  sku_status: SkuAvailability;
  price_loaded: boolean;
  has_personal_data?: boolean;
  has_hidden_history?: boolean;
} {
  return {
    scene: params.scene,
    sku_status: params.skuAvailability,
    price_loaded: Boolean(params.productPrice),
    ...(params.hasPersonalData !== undefined ? { has_personal_data: params.hasPersonalData } : {}),
    ...(params.hasHiddenHistory !== undefined ? { has_hidden_history: params.hasHiddenHistory } : {}),
  };
}

export function buildPaywallSkuLoadedParams(params: {
  source: string;
  scene: ProScene;
  skuAvailability: SkuAvailability;
  productPrice: string | null;
}): GrowthEventParams {
  return {
    source: params.source,
    scene: params.scene,
    sku_status: params.skuAvailability,
    price_loaded: Boolean(params.productPrice),
  };
}

export function buildPaywallDismissParams(params: {
  source: string;
  scene: ProScene;
  skuAvailability: SkuAvailability;
  dismissMethod: PaywallDismissMethod;
  hasPersonalData?: boolean;
  hasHiddenHistory?: boolean;
}): GrowthEventParams {
  return {
    source: params.source,
    scene: params.scene,
    sku_status: params.skuAvailability,
    dismiss_method: params.dismissMethod,
    ...(params.hasPersonalData !== undefined ? { has_personal_data: params.hasPersonalData } : {}),
    ...(params.hasHiddenHistory !== undefined ? { has_hidden_history: params.hasHiddenHistory } : {}),
  };
}

export function buildPaywallBuyTapParams(params: {
  source: string;
  scene: ProScene;
  skuAvailability: SkuAvailability;
  productPrice: string | null;
  productId?: string;
  hasPersonalData?: boolean;
  hasHiddenHistory?: boolean;
}): GrowthEventParams {
  return {
    source: params.source,
    scene: params.scene,
    sku_status: params.skuAvailability,
    price_loaded: Boolean(params.productPrice),
    product_id: params.productId ?? PRO_SKU,
    ...(params.hasPersonalData !== undefined ? { has_personal_data: params.hasPersonalData } : {}),
    ...(params.hasHiddenHistory !== undefined ? { has_hidden_history: params.hasHiddenHistory } : {}),
  };
}

export function buildPaywallRetryTapParams(params: {
  source: string;
  scene: ProScene;
  skuAvailability: SkuAvailability;
}): GrowthEventParams {
  return {
    source: params.source,
    scene: params.scene,
    sku_status: params.skuAvailability,
  };
}

/** 价格状态（每次打开付费墙 / 每次重试各上报一次，商店加载结束后；自动重试有结果时再补一次）。 */
export interface PaywallPriceStatusSnapshot {
  passPrice?: string | null;
  skuAvailability: SkuAvailability;
  productPrice: string | null;
  cachedPrice?: string | null;
  skuAttempt?: number;
  skuRetryPending?: boolean;
  skuFailureReason: string | null;
  skuErrorCode: string | null;
  skuBillingResponse?: string | null;
  skuFailureStage?: string | null;
}

/**
 * pro_paywall_price_status：无论成功、SKU 缺失、连接失败还是超时都上报，
 * 是"价格加载成功率"的唯一口径（按人算：任意一次 price_loaded=true 即成功）。
 * price_loaded 只看这次有没有从商店拿到价格，显示缓存价格时仍为 false、from_cache=true。
 */
export function buildPaywallPriceStatusParams(params: {
  source: string;
  scene: ProScene;
  action: PaywallPriceAction;
  loadMs: number;
  /** 从打开付费页到现在一共过了多久。 */
  waitMs?: number;
  snapshot: PaywallPriceStatusSnapshot;
}): GrowthEventParams {
  const priceLoaded = params.snapshot.skuAvailability === 'available' && Boolean(params.snapshot.productPrice);
  return {
    source: params.source,
    scene: params.scene,
    action: params.action,
    sku_status: params.snapshot.skuAvailability,
    price_loaded: priceLoaded,
    ...(params.snapshot.passPrice !== undefined ? { pass_price_loaded: Boolean(params.snapshot.passPrice) } : {}),
    ...(priceLoaded ? {} : { failure_reason: params.snapshot.skuFailureReason ?? 'unknown' }),
    ...(!priceLoaded && params.snapshot.skuErrorCode ? { error_code: params.snapshot.skuErrorCode } : {}),
    ...(!priceLoaded && params.snapshot.skuBillingResponse ? { billing_response: params.snapshot.skuBillingResponse } : {}),
    ...(!priceLoaded && params.snapshot.skuFailureStage ? { stage: params.snapshot.skuFailureStage } : {}),
    ...(params.snapshot.skuAttempt ? { attempt: params.snapshot.skuAttempt } : {}),
    from_cache: resolveDisplayPrice({ ...params.snapshot, cachedPrice: params.snapshot.cachedPrice ?? null }).fromCache,
    load_ms: Math.max(0, Math.round(params.loadMs)),
    ...(params.waitMs !== undefined ? { wait_ms: Math.max(0, Math.round(params.waitMs)) } : {}),
    product_id: PRO_SKU,
  };
}

/** 上报时没拿到价格、但还会自动重试：等重试有结果后再补报一次。 */
export function isAwaitingAutoRetry(snapshot: PaywallPriceStatusSnapshot): boolean {
  return !snapshot.productPrice && snapshot.skuRetryPending === true;
}

/** 每次进入付费页创建一个实例。重绘、展开 FAQ 或切换方案不增加同组方案的展示次数。 */
export function createPaywallImpressions() {
  const shown = new Set<string>();
  const opened = new Set<'features' | 'faq'>();
  return {
    plans(
      offer: { shown: 'none' | 'pass' | 'lifetime' | 'both'; selected: 'lifetime' | 'pass' | null },
      differenceShown: boolean,
      displayed: boolean,
    ): GrowthEventParams | null {
      if (!displayed || offer.shown === 'none' || shown.has(offer.shown)) return null;
      shown.add(offer.shown);
      return {
        plans_shown: offer.shown,
        selected_plan: offer.selected ?? 'none',
        difference_shown: offer.shown === 'both' && differenceShown,
      };
    },
    details(section: 'features' | 'faq'): GrowthEventParams | null {
      if (opened.has(section)) return null;
      opened.add(section);
      return { action: section };
    },
  };
}
