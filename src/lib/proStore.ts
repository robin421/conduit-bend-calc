/**
 * Pro 内购状态仓库：entitlement 单例（AsyncStorage + 进程内缓存 + listeners），
 * 仿照 benderSpecStore.ts 的模式。
 *
 * 顶层绝不 import/require 'react-native-iap'（测试经由 node --test 直接
 * import 本文件）。真网关经由默认懒加载（dynamic import ./rnIapGateway.ts）
 * 获得，测试通过 createProStore 注入内存 storage + 假网关。
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import {
  ALREADY_OWNED_CODE,
  NO_PREVIOUS_PURCHASE_MESSAGE,
  NO_LIFETIME_PURCHASE_MESSAGE,
  PASS_ENDED_MESSAGE,
  PASS_TIME_UNVERIFIED_MESSAGE,
  PRO_ENTITLEMENT_STORAGE_KEY,
  PRO_PRICE_STORAGE_KEY,
  PRICE_CHANGED_MESSAGE,
  PRO_SKU,
  SKU_UNAVAILABLE_MESSAGE,
  STORE_LOAD_TIMEOUT_MS,
  telemetryErrorCode,
  billingResponseFromError,
  extractPurchaseErrorCode,
  parseCachedProPrice,
  parseProEntitlement,
  purchaseErrorMessage,
  resolveProAccess,
  serializeCachedProPrice,
  serializeProEntitlement,
  shouldAutoRetryStoreLoad,
  type IapGateway,
  type IapProduct,
  type IapPurchaseInfo,
  type BillingResponseName,
  type ProAccess,
  type SkuAvailability,
  type SkuFailureReason,
} from './iap.ts';
import type { HistoryStorage } from './historyStore.ts';
import {
  comparePlans,
  isPassActive,
  normalizePurchaseTime,
  parseProPass,
  passExpiresAt,
  PRO_PASS_SKU,
  PRO_PASS_STORAGE_KEY,
  serializeProPass,
  type PlanComparison,
} from './proPass.ts';
import { createPurchaseFinisher, purchaseKey } from './purchaseCompletion.ts';
import type { PurchasePhase, ProScene } from './proFlow.ts';
import type { GrowthEvent, GrowthEventParams } from './growthEvents.ts';
import { isIosWeb } from './webClient.ts';

export interface BuyResult {
  ok: boolean;
  /** 失败时的用户可读英文提示；成功时为 null。 */
  message: string | null;
}

export interface RestoreResult {
  ok: boolean;
  found: boolean;
  /** found=false 或 ok=false 时的用户可读英文提示；成功找到时为 null。 */
  message: string | null;
}

export type ProPlan = 'lifetime' | 'pass';
export type ProProductId = typeof PRO_SKU | typeof PRO_PASS_SKU;

/** useProAccess() 返回的快照。 */
export interface ProAccessState {
  phase: PurchasePhase;
  access: ProAccess;
  /** 靠什么解锁的；同时有买断和通行证时算买断，没解锁时为 null。 */
  plan: ProPlan | null;
  /** 通行证到期时间（毫秒）；没买过为 null。 */
  passExpiresAt: number | null;
  /** 买过通行证但已到期。 */
  passExpired: boolean;
  /** 商店此刻的通行证价格；商品没上架或没查到时为 null，页面只显示买断。 */
  passPrice: string | null;
  planComparison: PlanComparison | null;
  lifetimePriceAvailable: boolean;
  passPriceAvailable: boolean;
  /** 本机保存的权益已读完；在这之前不能断定用户没买。 */
  entitlementLoaded: boolean;
  skuAvailability: SkuAvailability;
  /** 最近一次查询从商店拿到的 localizedPrice；没拿到时为 null。 */
  productPrice: string | null;
  /** 上次查到过的价格（跨启动保留），只用于展示，不能据此发起购买。 */
  cachedPrice: string | null;
  /** 最近一次加载未拿到可购买价格的原因；成功时为 null。 */
  skuFailureReason: SkuFailureReason | null;
  /** 最近一次加载失败的原生错误码（已收敛为低基数），供埋点。 */
  skuErrorCode: string | null;
  /** 最近一次加载失败还原出的 Billing 响应码名称，供埋点。 */
  skuBillingResponse: BillingResponseName | null;
  /** 最近一次加载失败发生在连接还是商品查询阶段。 */
  skuFailureStage: 'connect' | 'query' | null;
  /** 最近一次查询是这一轮的第几次尝试（1 起，自动重试累加）；还没查过为 0。 */
  skuAttempt: number;
  /** 这一轮失败后还有自动重试在等待或进行中。 */
  skuRetryPending: boolean;
  initialized: boolean;
  /** 最近一次购买/恢复错误的英文提示；无错误时为 null。 */
  lastError: string | null;
  /** 有一笔 pending 的购买等待支付完成。 */
  pendingPurchase: boolean;
}

interface InternalState {
  phase: PurchasePhase;
  skuAvailability: SkuAvailability;
  /** 已买断。 */
  purchased: boolean;
  passPurchasedAt: number | null;
  /** 只在启动、回到前台和购买时更新，不会在用户算到一半时变化。 */
  passActive: boolean;
  passPrice: string | null;
  planComparison: PlanComparison | null;
  lifetimePriceAvailable: boolean;
  passPriceAvailable: boolean;
  entitlementLoaded: boolean;
  productPrice: string | null;
  cachedPrice: string | null;
  skuFailureReason: SkuFailureReason | null;
  skuErrorCode: string | null;
  skuBillingResponse: BillingResponseName | null;
  skuFailureStage: 'connect' | 'query' | null;
  skuAttempt: number;
  skuRetryPending: boolean;
  initialized: boolean;
  lastError: string | null;
  pendingPurchase: boolean;
}

const INITIAL_STATE: InternalState = {
  phase: 'idle',
  skuAvailability: 'unknown',
  purchased: false,
  passPurchasedAt: null,
  passActive: false,
  passPrice: null,
  planComparison: null,
  lifetimePriceAvailable: false,
  passPriceAvailable: false,
  entitlementLoaded: false,
  productPrice: null,
  cachedPrice: null,
  skuFailureReason: null,
  skuErrorCode: null,
  skuBillingResponse: null,
  skuFailureStage: null,
  skuAttempt: 0,
  skuRetryPending: false,
  initialized: false,
  lastError: null,
  pendingPurchase: false,
};

/** 购买/恢复事件共用的来源属性；`source` 是旧字段，保留并同时带 `trigger_source`。 */
export interface PurchaseContext {
  source: string;
  scene: ProScene;
  trigger_source?: string;
  entry_point?: string;
}

export interface ProStore {
  init(): Promise<void>;
  refresh(): Promise<void>;
  buy(context?: PurchaseContext, productId?: ProProductId, expectedPrice?: string): Promise<BuyResult>;
  restore(context?: PurchaseContext): Promise<RestoreResult>;
  getAccess(): ProAccess;
  snapshot(): ProAccessState;
  subscribe(listener: () => void): () => void;
  setGateway(gateway: IapGateway): void;
  clearError(): void;
}

/** 懒网关提供者：默认 dynamic import 真网关，测试注入假网关。 */
export type IapGatewayProvider = () => Promise<IapGateway>;

export const PRO_PENDING_STORAGE_KEY = '@cbc:pro-pending-v1';

/** 连不上、断开或超时后，每次自动重试前的等待（毫秒）；用完就停，等用户重试或回到前台。 */
export const STORE_AUTO_RETRY_DELAYS_MS: readonly number[] = [2_000, 5_000, 15_000];

class StoreTimeoutError extends Error {
  constructor() { super('Store request timed out'); }
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new StoreTimeoutError()), ms);
    work.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error: unknown) => { clearTimeout(timer); reject(error); },
    );
  });
}

export interface ProStoreTimings {
  loadTimeoutMs?: number;
  autoRetryDelaysMs?: readonly number[];
  sleep?: (ms: number) => Promise<void>;
}

export function createProStore(
  storage: HistoryStorage,
  getGateway: IapGatewayProvider,
  options: {
    onEvent?: (name: GrowthEvent, params: GrowthEventParams) => void;
    onUserProperties?: (props: { is_pro: boolean }) => void;
    timings?: ProStoreTimings;
    now?: () => number;
  } = {},
): ProStore {
  const now = options.now ?? Date.now;
  const loadTimeoutMs = options.timings?.loadTimeoutMs ?? STORE_LOAD_TIMEOUT_MS;
  const autoRetryDelaysMs = options.timings?.autoRetryDelaysMs ?? STORE_AUTO_RETRY_DELAYS_MS;
  const sleep = options.timings?.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  /** 上次连接失败/超时：下次 init 前先 endConnection 重建 BillingClient。 */
  let needsReconnect = false;
  /** 每开始一次查询就递增，让还在等待的旧自动重试作废。 */
  let loadGeneration = 0;
  /** 每次 buy() 递增；同一次结账的取消/失败只上报一次（reject 与 errorListener 可能双发）。 */
  let checkoutAttempt = 0;
  let errorReportedForAttempt = -1;
  let state: InternalState = { ...INITIAL_STATE };
  const listeners = new Set<() => void>();
  let loadPromise: Promise<void> | null = null;
  let checkoutInFlight = false;
  let restoreInFlight: Promise<RestoreResult> | null = null;
  let listenersRegistered = false;
  let activeGateway: IapGateway | null = null;
  let gatewayProvider = getGateway;
  let unsubscribers: Array<() => void> = [];
  const unfinished = new Map<string, IapPurchaseInfo>();
  let purchaseEpoch = 0;
  let queryGeneration = 0;
  let checkoutContext: GrowthEventParams = {};
  let checkoutProduct: ProProductId = PRO_SKU;
  // 旧版只保存布尔值，未知商品时依靠完整的商店查询核对。
  let pendingProductId: ProProductId | null = null;
  let lastReportedIsPro: boolean | null = null;

  function emitEvent(name: GrowthEvent, params: GrowthEventParams): void {
    try { options.onEvent?.(name, params); } catch { /* telemetry is best-effort */ }
  }
  function emitUserPro(isPro: boolean): void {
    if (lastReportedIsPro === isPro) return;
    lastReportedIsPro = isPro;
    try { options.onUserProperties?.({ is_pro: isPro }); } catch { /* telemetry is best-effort */ }
  }
  function emit(outcome: string, extra: GrowthEventParams = {}, productId: string = checkoutProduct): void {
    emitEvent('pro_purchase_result', { ...checkoutContext, ...extra, outcome, product_id: productId });
  }
  function unlocked(): boolean {
    return state.purchased || state.passActive;
  }
  function ownedProduct(): ProProductId {
    return state.purchased ? PRO_SKU : PRO_PASS_SKU;
  }
  function setPatch(patch: Partial<InternalState>): void {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }
  function snapshot(): ProAccessState {
    const { purchased, passPurchasedAt, passActive, ...rest } = state;
    return {
      ...rest,
      // 没有 iOS 版 App 可买，iPhone / iPad 网页端直接开放全部功能。
      access: isIosWeb() ? 'unlocked' : resolveProAccess(state.skuAvailability, unlocked()),
      plan: purchased ? 'lifetime' : passActive ? 'pass' : null,
      passExpiresAt: passPurchasedAt === null ? null : passExpiresAt(passPurchasedAt),
      passExpired: passPurchasedAt !== null && !passActive,
    };
  }
  function refreshPassState(): void {
    const passActive = isPassActive(state.passPurchasedAt, now());
    if (passActive !== state.passActive) setPatch({ passActive });
  }
  async function persistEntitlement(purchased: boolean): Promise<void> {
    try { await storage.setItem(PRO_ENTITLEMENT_STORAGE_KEY, serializeProEntitlement({ purchased })); } catch { /* retain in-memory entitlement */ }
  }
  async function rememberPrice(price: string): Promise<void> {
    if (price === state.cachedPrice) return;
    setPatch({ cachedPrice: price });
    try { await storage.setItem(PRO_PRICE_STORAGE_KEY, serializeCachedProPrice(price)); } catch { /* display-only cache */ }
  }
  async function setPending(pending: boolean, productId: ProProductId | null = null): Promise<void> {
    pendingProductId = pending ? productId : null;
    setPatch({ pendingPurchase: pending });
    try { await storage.setItem(PRO_PENDING_STORAGE_KEY, JSON.stringify(pending ? { productId } : false)); } catch { /* queried again on resume */ }
  }
  async function clearPendingFor(productId: ProProductId): Promise<void> {
    if (state.pendingPurchase && (pendingProductId === productId || pendingProductId === null)) await setPending(false);
  }
  const finish = createPurchaseFinisher(async (purchase) => {
    if (!activeGateway) throw new Error('Store connection unavailable');
    await activeGateway.finishPurchase(purchase);
  });
  async function acknowledge(purchase: IapPurchaseInfo): Promise<void> {
    const key = purchaseKey(purchase);
    unfinished.set(key, purchase);
    try { await finish(purchase); unfinished.delete(key); } catch { /* retry on next foreground query */ }
  }
  async function handlePurchaseUpdate(purchase: IapPurchaseInfo, origin: 'listener' | 'startup' | 'refresh' | 'restore' = 'listener'): Promise<void> {
    if (purchase.productId !== PRO_SKU && purchase.productId !== PRO_PASS_SKU) return;
    purchaseEpoch++;
    if (purchase.isPending) {
      if (state.pendingPurchase && pendingProductId !== null && pendingProductId !== purchase.productId) return;
      if (state.phase === 'purchasing' && checkoutProduct !== purchase.productId) return;
      if (!state.purchased) {
        const wasPending = state.pendingPurchase;
        setPatch({ phase: 'pending', lastError: null });
        await setPending(true, purchase.productId as ProProductId);
        if (!wasPending) emit('pending', {}, purchase.productId);
      }
      return;
    }
    if (purchase.isPurchased === false) return;
    if (purchase.productId === PRO_PASS_SKU) return handlePassPurchase(purchase, origin);
    const wasPurchased = state.purchased;
    const newlyCompleted = !wasPurchased && origin !== 'restore' && (origin === 'listener' || state.pendingPurchase || state.phase === 'purchasing');
    setPatch({ purchased: true, lastError: null,
      phase: origin === 'restore' ? 'restored' : newlyCompleted ? 'purchased' : state.phase === 'purchased' ? 'purchased' : 'idle' });
    await Promise.all([persistEntitlement(true), clearPendingFor(PRO_SKU)]);
    emitUserPro(true);
    if (newlyCompleted) {
      emit('purchased', {}, PRO_SKU);
      emitEvent('pro_entitlement_granted', { ...checkoutContext, outcome: 'purchased', product_id: PRO_SKU });
    }
    await acknowledge(purchase);
  }
  async function handlePassPurchase(purchase: IapPurchaseInfo, origin: 'listener' | 'startup' | 'refresh' | 'restore'): Promise<void> {
    // 恢复时不能以当前时间冒充商店购买时间，否则每次恢复都会重新发放通行证。
    const purchasedAt = normalizePurchaseTime(purchase.purchasedAt);
    if (purchasedAt === null || purchasedAt > now()) {
      // 未核实时间的订单不能发新权益，保留已生效的本地通行证。用户可以重查，避免重复下单。
      if (!unlocked() && pendingProductId !== PRO_SKU && (state.phase !== 'purchasing' || checkoutProduct === PRO_PASS_SKU)) {
        setPatch({ phase: 'pending', lastError: PASS_TIME_UNVERIFIED_MESSAGE });
        await setPending(true, PRO_PASS_SKU);
      }
      return;
    }
    // 旧交易的延迟回调不能覆盖更新的通行证。
    if (state.passPurchasedAt !== null && purchasedAt < state.passPurchasedAt) return;
    const active = isPassActive(purchasedAt, now());
    const differentPurchase = purchasedAt !== state.passPurchasedAt;
    const belongsToOtherCheckout = (state.pendingPurchase && pendingProductId !== null && pendingProductId !== PRO_PASS_SKU)
      || (state.phase === 'purchasing' && checkoutProduct !== PRO_PASS_SKU);
    const newlyCompleted = active && differentPurchase && origin !== 'restore' && !belongsToOtherCheckout
      && (origin === 'listener' || state.pendingPurchase || state.phase === 'purchasing');
    // 通行证还有效时用户可能正在升级买断，重复查到它不能打断那次结账。
    const phase = active && origin === 'restore' && !belongsToOtherCheckout ? 'restored' : newlyCompleted ? 'purchased' : state.phase;
    setPatch({ passPurchasedAt: purchasedAt, passActive: active, phase, ...(newlyCompleted ? { lastError: null } : {}) });
    try { await storage.setItem(PRO_PASS_STORAGE_KEY, serializeProPass(purchasedAt)); } catch { /* retain in-memory entitlement */ }
    if (active && differentPurchase) await clearPendingFor(PRO_PASS_SKU);
    if (newlyCompleted) {
      emit('purchased', {}, PRO_PASS_SKU);
      emitEvent('pro_entitlement_granted', { ...checkoutContext, outcome: 'purchased', product_id: PRO_PASS_SKU });
    }
    if (!active) return;
    emitUserPro(true);
    await acknowledge(purchase);
  }
  function handlePurchaseError(error: { code?: string }): void {
    purchaseEpoch++;
    if (error.code === ALREADY_OWNED_CODE) {
      // Clear the checkout phase so the explicit restore operation can run.
      setPatch({ phase: 'idle' });
      void restoreAfterOwned().catch(() => undefined);
      return;
    }
    if (state.purchased || state.phase === 'purchased') return; // a late error must not undo a completed purchase
    if (error.code === 'E_USER_CANCELLED' && state.pendingPurchase) {
      if (pendingProductId !== null && pendingProductId !== checkoutProduct) return;
      void setPending(false);
    } else if (error.code === 'E_DEFERRED_PAYMENT' || state.pendingPurchase) {
      setPatch({ phase: 'pending', lastError: error.code === 'E_DEFERRED_PAYMENT' ? null : purchaseErrorMessage(error.code) });
      void setPending(true, checkoutProduct);
      return;
    }
    const cancelled = error.code === 'E_USER_CANCELLED';
    setPatch({ lastError: purchaseErrorMessage(error.code), phase: cancelled ? 'cancelled' : 'error' });
    void setPending(false);
    if (errorReportedForAttempt === checkoutAttempt) return;
    errorReportedForAttempt = checkoutAttempt;
    emit(cancelled ? 'cancelled' : 'failed', cancelled ? {} : { error_code: telemetryErrorCode(error) });
  }
  function registerListeners(gw: IapGateway): void {
    if (listenersRegistered) return;
    listenersRegistered = true;
    unsubscribers = [
      gw.onPurchaseUpdate((purchase) => { void handlePurchaseUpdate(purchase); }),
      gw.onPurchaseError(handlePurchaseError),
    ];
  }
  async function queryPurchases(gw: IapGateway, origin: 'startup' | 'refresh' | 'restore', isCurrent = () => true): Promise<boolean> {
    const epoch = purchaseEpoch;
    const generation = ++queryGeneration;
    const purchases: IapPurchaseInfo[] = gw.getPurchases
      ? await gw.getPurchases()
      : (await gw.getPurchasedSkus()).map((productId) => ({ productId, isPending: false }));
    // A newer listener/query result wins over an older async store snapshot.
    if (!isCurrent() || epoch !== purchaseEpoch || generation !== queryGeneration) return unlocked();
    const pro = purchases.filter((purchase) => purchase.productId === PRO_SKU || purchase.productId === PRO_PASS_SKU);
    const complete = pro.filter((purchase) => !purchase.isPending && purchase.isPurchased !== false);
    for (const purchase of complete) {
      if (!isCurrent()) return unlocked();
      await handlePurchaseUpdate(purchase, origin);
    }
    if (!isCurrent()) return unlocked();
    if (complete.some((purchase) => purchase.productId === PRO_SKU)) return true;
    // 有通行证的人也可能有一笔买断在等付款，所以还要看待支付的交易。
    const pending = pro.find((purchase) => purchase.isPending);
    if (pending) await handlePurchaseUpdate(pending, origin);
    else if (state.pendingPurchase && pendingProductId === PRO_PASS_SKU && complete.some(purchase =>
      purchase.productId === PRO_PASS_SKU && (!normalizePurchaseTime(purchase.purchasedAt) || purchase.purchasedAt! > now()))) {
      return false;
    } else if (state.pendingPurchase) {
      await setPending(false);
      setPatch({ phase: 'idle', lastError: null });
    }
    return complete.length > 0 && state.passActive;
  }
  async function fetchProducts(gw: IapGateway): Promise<{ lifetime: IapProduct | null; pass: IapProduct | null }> {
    if (!gw.fetchProducts) {
      const [lifetime, pass] = await Promise.allSettled([gw.fetchProduct(PRO_SKU), gw.fetchProduct(PRO_PASS_SKU)]);
      if (lifetime.status === 'rejected' && pass.status === 'rejected') throw lifetime.reason;
      return { lifetime: lifetime.status === 'fulfilled' && lifetime.value?.productId === PRO_SKU ? lifetime.value : null,
        pass: pass.status === 'fulfilled' && pass.value?.productId === PRO_PASS_SKU ? pass.value : null };
    }
    const products = await gw.fetchProducts([PRO_SKU, PRO_PASS_SKU]);
    const find = (sku: string) => products.find((product) => product.productId === sku) ?? null;
    return { lifetime: find(PRO_SKU), pass: find(PRO_PASS_SKU) };
  }
  /** 到期的通行证在商店里仍算“已拥有”，再买一张前要先消耗掉；查到新的一张还有效就直接沿用。 */
  async function releaseExpiredPass(gw: IapGateway): Promise<void> {
    if (state.passPurchasedAt === null || !gw.getPurchases || !gw.consumePurchase) return;
    const owned = await withTimeout(gw.getPurchases(), loadTimeoutMs);
    for (const purchase of owned) {
      if (purchase.productId !== PRO_PASS_SKU || purchase.isPending || purchase.isPurchased === false) continue;
      const purchasedAt = normalizePurchaseTime(purchase.purchasedAt);
      if (purchasedAt === null || purchasedAt > now()) throw new Error('Purchase time unavailable');
      await handlePurchaseUpdate(purchase, 'refresh');
      if (!isPassActive(purchasedAt, now()) && !state.passActive) await withTimeout(gw.consumePurchase(purchase), loadTimeoutMs);
    }
  }
  async function initialize(attempt: number): Promise<void> {
    const initial = !state.initialized;
    refreshPassState();
    // 后台重试，或已有价格可展示时，不把页面闪回加载状态。
    const quiet = attempt > 1 || Boolean(state.productPrice ?? state.cachedPrice);
    if (!quiet && !['purchasing', 'pending', 'restoring', 'purchased', 'restored'].includes(state.phase)) setPatch({ phase: 'loading' });
    if (initial) {
      try {
        const [entitlement, pending, savedPrice, savedPass] = await Promise.all([
          storage.getItem(PRO_ENTITLEMENT_STORAGE_KEY), storage.getItem(PRO_PENDING_STORAGE_KEY),
          // 读不到缓存价格不能连累权益读取。
          storage.getItem(PRO_PRICE_STORAGE_KEY).catch(() => null),
          storage.getItem(PRO_PASS_STORAGE_KEY).catch(() => null),
        ]);
        const purchased = parseProEntitlement(entitlement).purchased;
        const cachedPrice = state.cachedPrice ?? parseCachedProPrice(savedPrice);
        const passPurchasedAt = state.passPurchasedAt ?? parseProPass(savedPass);
        let pendingValue: unknown = null;
        try { pendingValue = JSON.parse(pending ?? 'null'); } catch { /* legacy or damaged */ }
        const pendingId = pendingValue && typeof pendingValue === 'object'
          ? (pendingValue as { productId?: unknown }).productId : null;
        pendingProductId = pendingId === PRO_SKU || pendingId === PRO_PASS_SKU ? pendingId : null;
        if (pendingProductId) checkoutProduct = pendingProductId;
        setPatch({ purchased: state.purchased || purchased, entitlementLoaded: true,
          passPurchasedAt, passActive: isPassActive(passPurchasedAt, now()), pendingPurchase: !purchased && (pendingValue === true || pendingProductId !== null), cachedPrice,
          ...(cachedPrice && state.phase === 'loading' ? { phase: 'idle' as const } : {}) });
      } catch { /* store query below is authoritative for new purchases */ }
    }
    try {
      const gw = await gatewayProvider();
      activeGateway = gw;
      let connected = false;
      let expired = false;
      try {
        const { lifetime: product, pass } = await withTimeout((async () => {
          // 结账进行中不能断开：endConnection 会让未完成的购买请求直接失败。
          if (needsReconnect && gw.end && state.phase !== 'purchasing') { try { await gw.end(); } catch { /* reconnect anyway */ } }
          setPatch({ lifetimePriceAvailable: false, passPriceAvailable: false });
          try { await gw.init(); } catch (error) { throw { stage: 'connect', error }; }
          if (expired) throw new StoreTimeoutError(); // 这次已判超时，不再改动新一次查询的状态
          connected = true;
          needsReconnect = false;
          registerListeners(gw);
          try { return await fetchProducts(gw); } catch (error) { throw { stage: 'query', error }; }
        })(), loadTimeoutMs);
        const price = product?.localizedPrice?.trim() || null;
        const reason: SkuFailureReason | null = !product ? 'product_empty' : !price ? 'price_blank' : null;
        const passPrice = pass?.localizedPrice?.trim() || null;
        setPatch({
          skuAvailability: product ? 'available' : 'unavailable', productPrice: price, skuAttempt: attempt,
          passPrice, planComparison: comparePlans(product, pass),
          lifetimePriceAvailable: Boolean(price), passPriceAvailable: Boolean(passPrice),
          skuFailureReason: reason, skuErrorCode: null, skuBillingResponse: null, skuFailureStage: null,
          // A stale "store unavailable" message must not sit under a freshly loaded price.
          ...((price || passPrice) && state.lastError === SKU_UNAVAILABLE_MESSAGE ? { lastError: null } : {}),
        });
        if (price) void rememberPrice(price);
      } catch (raw) {
        expired = true;
        const staged = raw as { stage?: 'connect' | 'query'; error?: unknown };
        const reason: SkuFailureReason = raw instanceof StoreTimeoutError ? 'timeout'
          : staged?.stage === 'query' ? 'query_failed' : 'connection_failed';
        const response = reason === 'timeout' ? null : billingResponseFromError(staged?.error) ?? null;
        if (reason !== 'query_failed' || response === 'SERVICE_DISCONNECTED') needsReconnect = true;
        setPatch({ skuAvailability: 'unknown', productPrice: null, passPrice: null, planComparison: null,
          lifetimePriceAvailable: false, passPriceAvailable: false, skuFailureReason: reason, skuAttempt: attempt,
          skuErrorCode: reason === 'timeout' ? null : telemetryErrorCode(staged?.error) ?? null,
          skuBillingResponse: response,
          skuFailureStage: reason === 'timeout' ? null : staged?.stage ?? 'connect' });
      }
      if (connected) {
        // Ownership must be queried even if product lookup is unavailable.
        try { await withTimeout(queryPurchases(gw, initial ? 'startup' : 'refresh'), loadTimeoutMs); } catch { /* retain offline entitlement / pending state */ }
        for (const purchase of unfinished.values()) await acknowledge(purchase);
      }
    } catch (error) {
      needsReconnect = true;

      setPatch({ skuAvailability: 'unknown', productPrice: null, passPrice: null, planComparison: null,
        lifetimePriceAvailable: false, passPriceAvailable: false, skuFailureReason: 'connection_failed', skuAttempt: attempt,
        skuErrorCode: telemetryErrorCode(error) ?? null,
        skuBillingResponse: billingResponseFromError(error) ?? null, skuFailureStage: 'connect' });
    }
    finally {
      setPatch({ initialized: true, phase: state.pendingPurchase ? 'pending' : state.phase === 'loading' ? 'idle' : state.phase });
      emitUserPro(unlocked());
    }
  }
  function startLoad(attempt: number): Promise<void> {
    loadGeneration++;
    loadPromise = initialize(attempt).finally(() => { loadPromise = null; planAutoRetry(attempt); });
    return loadPromise;
  }
  /** 重试在后台等待，不算在 loadPromise 里：购买和手动重试不用等它。 */
  function planAutoRetry(attempt: number): void {
    const delay = autoRetryDelaysMs[attempt - 1];
    const willRetry = delay !== undefined && shouldAutoRetryStoreLoad(state.skuFailureReason, state.skuBillingResponse);
    if (state.skuRetryPending !== willRetry) setPatch({ skuRetryPending: willRetry });
    if (!willRetry) return;
    const generation = loadGeneration;
    void sleep(delay).then(() => {
      if (generation !== loadGeneration) return; // 期间已重新查过
      if (checkoutInFlight || restoreInFlight || state.phase === 'purchasing') {
        setPatch({ skuRetryPending: false }); // 结账和恢复优先，不插队重连
        return;
      }
      void startLoad(attempt + 1);
    });
  }
  function load(): Promise<void> { return loadPromise ?? startLoad(1); }
  function init(): Promise<void> { return state.initialized ? Promise.resolve() : load(); }
  function refresh(): Promise<void> { return load(); }

  async function buy(context?: PurchaseContext, productId: ProProductId = PRO_SKU, expectedPrice?: string): Promise<BuyResult> {
    // 通行证用户可以升级买断；买断用户不需要再买任何东西。
    const alreadyOwned = () => state.purchased || (productId === PRO_PASS_SKU && state.passActive);
    if (checkoutInFlight || restoreInFlight || state.pendingPurchase || state.phase === 'purchasing') {
      return { ok: false, message: state.pendingPurchase ? 'Payment is pending. Do not purchase again.' : 'A store operation is already in progress.' };
    }
    checkoutInFlight = true;
    checkoutContext = context ? { ...context } : {};
    checkoutProduct = productId;
    try {
      // 付款前重查，比较用户点击时看到的价格。调用者未传价时使用当前快照。
      const shownPrice = expectedPrice ?? (productId === PRO_SKU ? state.productPrice : state.passPrice);
      await load();
      if (alreadyOwned()) return { ok: true, message: null };
      if (state.pendingPurchase) return { ok: false, message: 'Payment is pending. Do not purchase again.' };
      const price = productId === PRO_SKU ? state.productPrice : state.passPrice;
      const available = productId === PRO_SKU ? state.lifetimePriceAvailable : state.passPriceAvailable;
      if (!available || !price) {
        setPatch({ lastError: SKU_UNAVAILABLE_MESSAGE, phase: 'error' });
        emit('blocked_no_price', { sku_status: state.skuAvailability, failure_reason: state.skuFailureReason ?? undefined });
        return { ok: false, message: SKU_UNAVAILABLE_MESSAGE };
      }
      if (shownPrice && shownPrice !== price) {
        setPatch({ lastError: PRICE_CHANGED_MESSAGE, phase: 'error' });
        return { ok: false, message: PRICE_CHANGED_MESSAGE };
      }
      const gw = activeGateway ?? await gatewayProvider();
      activeGateway = gw;
      registerListeners(gw);
      setPatch({ phase: 'purchasing', lastError: null });
      purchaseEpoch++;
      checkoutAttempt++;
      if (productId === PRO_PASS_SKU) {
        await releaseExpiredPass(gw);
        if (alreadyOwned()) return { ok: true, message: null };
      }
      emitEvent('pro_checkout_started', { ...checkoutContext, product_id: productId });
      await gw.requestPurchase(productId);
      // Resolving requestPurchase only means the store sheet was launched.
      return { ok: true, message: null };
    } catch (raw) {
      const code = extractPurchaseErrorCode(raw);
      if (code === ALREADY_OWNED_CODE) {
        setPatch({ phase: 'idle' });
        const restored = await restoreAfterOwned();
        return { ok: restored.found, message: restored.message };
      }
      handlePurchaseError({ code });
      return { ok: false, message: purchaseErrorMessage(code) };
    } finally { checkoutInFlight = false; }
  }
  async function restoreOperation(): Promise<RestoreResult> {
    if (loadPromise) await loadPromise;
    let current = true;
    setPatch({ phase: 'restoring', lastError: null });
    emitEvent('pro_restore_started', { ...checkoutContext });
    try {
      const gw = activeGateway ?? await gatewayProvider();
      activeGateway = gw;
      const found = await withTimeout((async () => {
        if (needsReconnect && gw.end) { try { await gw.end(); } catch { /* reconnect anyway */ } }
        await gw.init();
        if (!current) return false;
        needsReconnect = false;
        registerListeners(gw);
        return queryPurchases(gw, 'restore', () => current);
      })(), loadTimeoutMs);
      const upgrading = checkoutContext.entry_point === 'pass_upgrade' || checkoutContext.source === 'pass_upgrade';
      if (upgrading && !state.purchased && state.passActive) {
        setPatch({ phase: state.pendingPurchase ? 'pending' : 'idle', lastError: NO_LIFETIME_PURCHASE_MESSAGE });
        emitEvent('pro_restore_result', { ...checkoutContext, outcome: 'not_found' });
        return { ok: true, found: false, message: NO_LIFETIME_PURCHASE_MESSAGE };
      }
      if (found) {
        emit('restored', {}, ownedProduct());
        emitEvent('pro_entitlement_granted', { ...checkoutContext, outcome: 'restored', product_id: ownedProduct() });
        emitEvent('pro_restore_result', { ...checkoutContext, outcome: 'found' });
        emitUserPro(true);
        return { ok: true, found: true, message: null };
      }
      const message = state.pendingPurchase && state.lastError === PASS_TIME_UNVERIFIED_MESSAGE ? PASS_TIME_UNVERIFIED_MESSAGE
        : state.pendingPurchase ? 'Payment pending. Complete payment before restoring Pro.'
        : state.passPurchasedAt !== null ? PASS_ENDED_MESSAGE : NO_PREVIOUS_PURCHASE_MESSAGE;
      setPatch({ phase: state.pendingPurchase ? 'pending' : 'idle', lastError: message });
      emitEvent('pro_restore_result', { ...checkoutContext, outcome: 'not_found' });
      return { ok: true, found: false, message };
    } catch (error) {
      needsReconnect = true;
      const message = purchaseErrorMessage('E_NETWORK_ERROR');
      setPatch({ phase: state.pendingPurchase ? 'pending' : 'error', lastError: message });
      emitEvent('pro_restore_result', error instanceof StoreTimeoutError
        ? { ...checkoutContext, outcome: 'failed', failure_reason: 'timeout' }
        : { ...checkoutContext, outcome: 'failed', error_code: telemetryErrorCode(error), billing_response: billingResponseFromError(error) });
      return { ok: false, found: false, message };
    } finally { current = false; }
  }
  function restore(context?: PurchaseContext): Promise<RestoreResult> {
    if (restoreInFlight) return restoreInFlight;
    if (checkoutInFlight || state.phase === 'purchasing') return Promise.resolve({ ok: false, found: false, message: 'A purchase is already in progress.' });
    if (context) checkoutContext = { ...context };
    return restoreAfterOwned();
  }
  function restoreAfterOwned(): Promise<RestoreResult> {
    if (!restoreInFlight) restoreInFlight = restoreOperation().finally(() => { restoreInFlight = null; });
    return restoreInFlight;
  }
  const store: ProStore = {
    init, refresh, buy, restore,
    getAccess: () => resolveProAccess(state.skuAvailability, unlocked()), snapshot,
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    clearError: () => setPatch({ lastError: null, phase: ['error', 'cancelled'].includes(state.phase) ? 'idle' : state.phase }),
    setGateway(gateway) {
      for (const unsubscribe of unsubscribers) { try { unsubscribe(); } catch { /* ignore */ } }
      unsubscribers = []; activeGateway = null; listenersRegistered = false;
      gatewayProvider = () => Promise.resolve(gateway);
      setPatch({ initialized: false });
    },
  };
  return store;
}

function defaultGatewayProvider(): Promise<IapGateway> {
  // 真网关模块懒加载：require 只在 App 内首次调用 init/buy/restore 时执行；
  // node --test 下测试注入假网关，此分支永不执行。
  //（Metro/Hermes 运行时提供 require；tsc 下 @types/node 提供其类型。）
  const m = require('./rnIapGateway.ts') as {
    createRnIapGateway(): IapGateway;
  };
  return Promise.resolve(m.createRnIapGateway());
}

const singleton = createProStore(AsyncStorage, () => {
  if (!defaultGatewayPromise) {
    defaultGatewayPromise = defaultGatewayProvider();
  }
  return defaultGatewayPromise;
}, {
  onEvent: (name, params) => {
    // Keep the native analytics dependency out of pure store tests.
    try { require('./growth').trackGrowthEvent(name, params); } catch { /* best-effort */ }
  },
  onUserProperties: (props) => {
    try { require('./amplitude').setAmplitudeUserProperties(props); } catch { /* best-effort */ }
  },
});
let defaultGatewayPromise: Promise<IapGateway> | null = null;

/** 供测试/特殊场景替换网关；替换后下一次 init 会重新执行。 */
export function setIapGateway(gateway: IapGateway): void {
  singleton.setGateway(gateway);
}

/** App 启动时调用一次（fire-and-forget）。 */
export function initProIap(): Promise<void> {
  return singleton.init();
}

/** 付费墙在产品信息缺失时调用，强制重查。 */
export function refreshProIap(): Promise<void> {
  return singleton.refresh();
}

export function buyPro(context?: PurchaseContext, productId?: ProProductId, expectedPrice?: string): Promise<BuyResult> {
  return singleton.buy(context, productId, expectedPrice);
}

export function restorePro(context?: PurchaseContext): Promise<RestoreResult> {
  return singleton.restore(context);
}

export function clearProError(): void {
  singleton.clearError();
}

export function getCurrentProAccess(): ProAccess {
  return singleton.getAccess();
}

export function getCurrentProState(): ProAccessState { return singleton.snapshot(); }

/**
 * Pro 访问态 hook：sku 可用性 / 购买态任一变化即重渲染。
 * 初始快照来自进程内缓存（App 启动时 initProIap 已预热）。
 */
export function useProAccess(): ProAccessState {
  const [state, setState] = useState<ProAccessState>(() => singleton.snapshot());
  useEffect(() => {
    const unsubscribe = singleton.subscribe(() => setState(singleton.snapshot()));
    setState(singleton.snapshot());
    return unsubscribe;
  }, []);
  return state;
}
