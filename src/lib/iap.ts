/**
 * Pro 内购（一次性买断）的纯逻辑层：常量、三态类型、访问判定、
 * entitlement 序列化/解析、错误文案映射。
 *
 * 纯 TypeScript，无任何运行时导入（包括 react-native），
 * 可被 node --test 直接 import。
 */

/** Pro 一次性买断商品 SKU（Google Play / App Store 托管商品，需在控制台创建）。 */
export const PRO_SKU = 'cbc_pro_lifetime';

/** entitlement 在 AsyncStorage 中的存储键。 */
export const PRO_ENTITLEMENT_STORAGE_KEY = '@cbc:pro-entitlement-v1';

/**
 * SKU 可用性三态：
 * - 'available'：商店可解析到该 SKU，走正常购买流程；
 * - 'unavailable'：商店解析不到该 SKU（商品未建/已下架/查询失败但明确无此商品）；
 * - 'unknown'：尚未查询成功（离线/异常/超时）。
 *
 * 安全语义（fail-closed）：'unavailable' / 'unknown' 只影响购买入口的展示，
 * 绝不作为解锁依据。解锁的唯一凭证是已验证的购买（purchased=true）。
 */
export type SkuAvailability = 'available' | 'unavailable' | 'unknown';

/** Pro 功能访问态：'unlocked' 全开，'locked' 锁定 Pro 功能。 */
export type ProAccess = 'unlocked' | 'locked';

/**
 * 访问判定（fail-closed）：
 * 解锁的唯一凭证是已验证的购买（purchased=true），来源只有三处：
 *  1. 商店 getPurchasedSkus/getAvailablePurchases 返回该 SKU；
 *  2. purchaseUpdatedListener 送达该 SKU 的非 pending 购买；
 *  3. 本地 entitlement 缓存（仅由 1/2 写入，用于已购用户离线启动）。
 * SKU 查不到 / 查询失败 / 离线 / 超时 → 一律 locked，绝不自动解锁。
 * sku 参数仅用于购买入口的 UI 展示分支，不参与解锁判定。
 */
export function resolveProAccess(sku: SkuAvailability, purchased: boolean): ProAccess {
  if (purchased) {
    return 'unlocked';
  }
  return 'locked';
}

/** SKU 不可购买时（unknown/unavailable）付费墙的英文提示。 */
export const PASS_TIME_UNVERIFIED_MESSAGE = 'Waiting for Google Play to verify the purchase date. Check again before buying.';
export const NO_LIFETIME_PURCHASE_MESSAGE = 'No lifetime purchase found. Your 30-day pass remains active.';

export const PRICE_CHANGED_MESSAGE = 'Price updated. Please review the new price and try again.';

export const SKU_UNAVAILABLE_MESSAGE =
  'Purchase temporarily unavailable. Please check your connection and try again.';

/**
 * 价格/商品加载失败的原因（低基数，可直接上报埋点）：
 * - 'timeout'：initConnection/getProducts 超时未返回；
 * - 'connection_failed'：initConnection 抛错或返回 false；
 * - 'query_failed'：已连接，但 getProducts 抛错；
 * - 'product_empty'：getProducts 返回空（SKU 未激活 / 非 Play 安装 / 测试账号未授权）；
 * - 'price_blank'：商品返回但 localizedPrice 为空。
 */
export type SkuFailureReason = 'timeout' | 'connection_failed' | 'query_failed' | 'product_empty' | 'price_blank';

/** 商店加载整体超时（毫秒）。 */
export const STORE_LOAD_TIMEOUT_MS = 10_000;

/** 上次从商店查到的价格，只用于展示；发起购买前必须重新查到商品。 */
export const PRO_PRICE_STORAGE_KEY = '@cbc:pro-price-v1';

export function serializeCachedProPrice(price: string): string {
  return JSON.stringify({ sku: PRO_SKU, price });
}

/** 空值、损坏或属于其他商品的缓存一律当作没有。 */
export function parseCachedProPrice(raw: string | null): string | null {
  try {
    const value = JSON.parse(raw ?? 'null') as { sku?: unknown; price?: unknown } | null;
    if (!value || value.sku !== PRO_SKU || typeof value.price !== 'string') return null;
    const price = value.price.trim();
    return price.length > 0 && price.length <= 40 ? price : null;
  } catch {
    return null;
  }
}

/**
 * 付费页该显示的价格。商店明确答复没有这个商品时不拿旧价格顶替，
 * 只有查询失败或还没查完（unknown）时才用缓存。
 */
export function resolveDisplayPrice(state: {
  skuAvailability: SkuAvailability;
  productPrice: string | null;
  cachedPrice: string | null;
}): { price: string | null; fromCache: boolean } {
  if (state.skuAvailability === 'available') return { price: state.productPrice, fromCache: false };
  if (state.skuAvailability === 'unknown' && state.cachedPrice) return { price: state.cachedPrice, fromCache: true };
  return { price: null, fromCache: false };
}

/** 将原生错误码收敛为低基数埋点值；非 E_XXX 形式一律 'other'。 */
export function telemetryErrorCode(error: unknown): string | undefined {
  if (error === undefined || error === null) return undefined;
  const code = extractPurchaseErrorCode(error);
  return code && /^E_[A-Z_]{1,40}$/.test(code) ? code : 'other';
}

/** 本地 entitlement：是否已购买 Pro。 */
export interface ProEntitlement {
  purchased: boolean;
}

/**
 * 解析存储的 entitlement。空值 / 非法 JSON / 形状不对 → 安全回退
 * { purchased: false }，不抛异常（刷新 entitlement 靠商店查询兜底）。
 */
export function parseProEntitlement(raw: string | null): ProEntitlement {
  if (!raw) {
    return { purchased: false };
  }
  try {
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === 'object' &&
      value !== null &&
      typeof (value as Record<string, unknown>).purchased === 'boolean'
    ) {
      return { purchased: (value as ProEntitlement).purchased };
    }
    return { purchased: false };
  } catch {
    return { purchased: false };
  }
}

export function serializeProEntitlement(entitlement: ProEntitlement): string {
  return JSON.stringify({ purchased: entitlement.purchased === true });
}

/** 商店返回的商品（平台无关的最小子集）。 */
export interface IapProduct {
  productId: string;
  localizedPrice: string;
  /** 百万分之一货币单位，只用于方案对比。 */
  priceMicros?: number;
  currency?: string;
}

/** 网关上报的购买信息（平台无关的最小子集）。 */
export interface IapPurchaseInfo {
  productId: string;
  /** 商店记录的购买时间（毫秒），通行证靠它算到期。 */
  purchasedAt?: number;
  purchaseToken?: string;
  transactionId?: string;
  /** 原生网关明确区分未知状态；旧测试网关可省略。 */
  isPurchased?: boolean;
  /** true = 支付尚未完成（如 Android PENDING），此时不解锁。 */
  isPending: boolean;
}

/** 网关上报的购买错误（平台无关的最小子集）。 */
export interface IapPurchaseError {
  /** react-native-iap 的 ErrorCode 字符串，如 'E_USER_CANCELLED'。 */
  code?: string;
  message: string;
}

export type IapUnsubscribe = () => void;

/**
 * IAP 网关接口。真实现见 rnIapGateway.ts（对 'react-native-iap'
 * 只做函数内懒 require），测试用假网关实现此接口。
 */
export interface IapGateway {
  /** 连接商店（Android 必需）。失败时抛异常。 */
  init(): Promise<void>;
  /** 断开商店连接；失败后重连前调用，可选。 */
  end?(): Promise<void>;
  /** 查询单个商品；解析不到返回 null（SKU 未配置）。失败时抛异常。 */
  fetchProduct(sku: string): Promise<IapProduct | null>;
  /** 一次查询多个商品，只返回商店里有的；没有实现时只查买断商品。 */
  fetchProducts?(skus: string[]): Promise<IapProduct[]>;
  /** 发起购买。购买结果经由 onPurchaseUpdate 回调送达（iOS 可能直接 resolve）。 */
  requestPurchase(sku: string): Promise<void>;
  /** 完成交易（非消耗型：acknowledge）。幂等。 */
  finishPurchase(purchase: IapPurchaseInfo): Promise<void>;
  /** 消耗已到期的通行证，之后才能再买一张。 */
  consumePurchase?(purchase: IapPurchaseInfo): Promise<void>;
  /** 返回当前用户已拥有的 SKU 列表（用于启动刷新与恢复购买）。 */
  getPurchasedSkus(): Promise<string[]>;
  /** 包含待支付状态，供前台恢复与补确认使用。 */
  getPurchases?(): Promise<IapPurchaseInfo[]>;
  onPurchaseUpdate(cb: (purchase: IapPurchaseInfo) => void): IapUnsubscribe;
  onPurchaseError(cb: (error: IapPurchaseError) => void): IapUnsubscribe;
}

/** 从未知错误中提取 react-native-iap 的错误码字符串。 */
export function extractPurchaseErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null) {
    const code = (error as Record<string, unknown>).code;
    if (typeof code === 'string' && code !== '') {
      return code;
    }
  }
  return undefined;
}

/** react-native-iap 的 E_ALREADY_OWNED：用户已拥有该商品，走恢复流程即可。 */
export const ALREADY_OWNED_CODE = 'E_ALREADY_OWNED';

/** 只说连不上 Google Play，不断定用户没联网：这几个错误码也可能是商店服务自身的问题。 */
export const NETWORK_MESSAGE =
  "Can't reach Google Play. Check your connection and try again. Your previous purchase status is kept.";

/**
 * 购买错误 → 用户可懂的英文提示。
 * 映射依据 react-native-iap v12 的 ErrorCode 枚举。
 */
export function purchaseErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'E_USER_CANCELLED':
      return 'Purchase cancelled.';
    case 'E_NETWORK_ERROR':
    case 'E_REMOTE_ERROR':
    case 'E_SERVICE_ERROR':
    case 'E_IAP_NOT_AVAILABLE':
    case 'E_NOT_PREPARED':
      return NETWORK_MESSAGE;
    case 'E_DEFERRED_PAYMENT':
      return 'Payment pending. Pro will unlock automatically once it completes.';
    default:
      return 'Purchase failed. Please try again.';
  }
}

/** 恢复购买时商店无记录 → 用户可懂的英文提示。 */
export const NO_PREVIOUS_PURCHASE_MESSAGE = 'No previous purchase found.';

/** 恢复购买时只找到一张已到期的通行证。 */
export const PASS_ENDED_MESSAGE = 'Your 30-day pass has ended.';

/**
 * Billing 诊断（低基数）：react-native-iap 12 的 PlayUtils 把多个 BillingResponseCode
 * 合并成同一个 E_* 码（SERVICE_UNAVAILABLE 与 BILLING_UNAVAILABLE 都是 E_SERVICE_ERROR，
 * SERVICE_DISCONNECTED 与 NETWORK_ERROR 都是 E_NETWORK_ERROR），但每个响应码的 message
 * 文案是唯一的。这里按 message 还原响应码名称，只用于埋点，不影响任何解锁判定。
 */
export type BillingResponseName =
  | 'SERVICE_DISCONNECTED'
  | 'NETWORK_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'BILLING_UNAVAILABLE'
  | 'FEATURE_NOT_SUPPORTED'
  | 'ITEM_UNAVAILABLE'
  | 'DEVELOPER_ERROR'
  | 'ERROR'
  | 'PLAY_SERVICES_UNAVAILABLE'
  | 'AUTO_INIT_FAILED'
  | 'CONNECTION_FALSE'
  | 'OTHER';

/** message 前缀 → 响应码名称（来自 react-native-iap 12.16.4 android/src/play PlayUtils.kt / RNIapModule.kt）。 */
const BILLING_MESSAGE_PREFIXES: ReadonlyArray<readonly [string, BillingResponseName]> = [
  ['The service is disconnected', 'SERVICE_DISCONNECTED'],
  ['You have problem with network connection', 'NETWORK_ERROR'],
  ['The service is unreachable', 'SERVICE_UNAVAILABLE'],
  ['Billing is unavailable', 'BILLING_UNAVAILABLE'],
  ['This feature is not available on your device', 'FEATURE_NOT_SUPPORTED'],
  ['That item is unavailable', 'ITEM_UNAVAILABLE'],
  ['Google is indicating that we have some issue connecting to payment', 'DEVELOPER_ERROR'],
  ['An unknown or unexpected error has occurred', 'ERROR'],
  ['Google Play Services are not available on this device', 'PLAY_SERVICES_UNAVAILABLE'],
  ['Unable to auto-initialize connection', 'AUTO_INIT_FAILED'],
  ['IAP connection unavailable', 'CONNECTION_FALSE'],
];

const NON_RECOVERABLE_BILLING_RESPONSES: ReadonlySet<BillingResponseName> = new Set([
  'BILLING_UNAVAILABLE',
  'FEATURE_NOT_SUPPORTED',
  'PLAY_SERVICES_UNAVAILABLE',
  'DEVELOPER_ERROR',
  'ITEM_UNAVAILABLE',
]);

/** 区分瞬时连接异常（值得自动重连）与设备/商店不支持类异常（停止无意义自动重试）。 */
export function isRecoverableBillingResponse(
  response: BillingResponseName | null | undefined,
): boolean {
  if (!response) return true;
  return !NON_RECOVERABLE_BILLING_RESPONSES.has(response);
}

/** 连不上、断开和超时值得自动重试；商店已明确答复或设备不支持的不重试。 */
export function shouldAutoRetryStoreLoad(
  reason: SkuFailureReason | null,
  response: BillingResponseName | null,
): boolean {
  if (reason === 'timeout') return true;
  return (reason === 'connection_failed' || reason === 'query_failed') && isRecoverableBillingResponse(response);
}

/** 付费页按失败原因给出不同说明。 */
export type StoreFailureKind =
  | 'network'
  | 'account'
  | 'update_store'
  | 'unsupported_device'
  | 'product_missing'
  | 'generic';

const NETWORK_BILLING_RESPONSES: ReadonlySet<BillingResponseName> = new Set([
  'NETWORK_ERROR',
  'SERVICE_DISCONNECTED',
  'SERVICE_UNAVAILABLE',
  'AUTO_INIT_FAILED',
  'CONNECTION_FALSE',
]);

export function storeFailureKind(
  reason: SkuFailureReason | null | undefined,
  response: BillingResponseName | null | undefined,
): StoreFailureKind {
  if (reason === 'product_empty') return 'product_missing';
  if (response === 'BILLING_UNAVAILABLE') return 'account';
  if (response === 'FEATURE_NOT_SUPPORTED') return 'update_store';
  if (response === 'PLAY_SERVICES_UNAVAILABLE') return 'unsupported_device';
  if (reason === 'timeout' || (response && NETWORK_BILLING_RESPONSES.has(response))) return 'network';
  if (reason === 'connection_failed' && isRecoverableBillingResponse(response)) return 'network';
  return 'generic';
}

/** 从原生错误还原 Billing 响应码名称；无错误返回 undefined，未知文案返回 'OTHER'。 */
export function billingResponseFromError(error: unknown): BillingResponseName | undefined {
  if (error === undefined || error === null) return undefined;
  const message = typeof error === 'object'
    ? (error as Record<string, unknown>).message
    : typeof error === 'string' ? error : undefined;
  if (typeof message !== 'string' || message === '') return 'OTHER';
  for (const [prefix, name] of BILLING_MESSAGE_PREFIXES) {
    if (message.startsWith(prefix)) return name;
  }
  return 'OTHER';
}

/**
 * 商店层返回的英文提示 → i18n key（付费墙展示时本地化）。
 * 存储层保持英文常量以便测试与埋点稳定；未识别的文案原样展示。
 */
export const PURCHASE_MESSAGE_KEYS = {
  [SKU_UNAVAILABLE_MESSAGE]: 'paywall.msg.storeUnavailable',
  [PRICE_CHANGED_MESSAGE]: 'paywall.msg.priceChanged',
  [PASS_TIME_UNVERIFIED_MESSAGE]: 'paywall.msg.passTimeUnverified',
  [NO_LIFETIME_PURCHASE_MESSAGE]: 'paywall.msg.noLifetimePurchase',
  [NO_PREVIOUS_PURCHASE_MESSAGE]: 'paywall.msg.noPreviousPurchase',
  [PASS_ENDED_MESSAGE]: 'paywall.msg.passEnded',
  'Purchase cancelled.': 'paywall.msg.cancelled',
  [NETWORK_MESSAGE]: 'paywall.msg.network',
  'Payment pending. Pro will unlock automatically once it completes.': 'paywall.msg.pendingAutoUnlock',
  'Purchase failed. Please try again.': 'paywall.msg.failed',
  'Payment is pending. Do not purchase again.': 'paywall.msg.pendingNoRepeat',
  'A store operation is already in progress.': 'paywall.msg.operationInProgress',
  'A purchase is already in progress.': 'paywall.msg.purchaseInProgress',
  'Payment pending. Complete payment before restoring Pro.': 'paywall.msg.pendingBeforeRestore',
} as const;

export type PurchaseMessageKey = (typeof PURCHASE_MESSAGE_KEYS)[keyof typeof PURCHASE_MESSAGE_KEYS];

export function purchaseMessageKey(message: string | null | undefined): PurchaseMessageKey | null {
  if (!message) return null;
  return (PURCHASE_MESSAGE_KEYS as Record<string, PurchaseMessageKey>)[message] ?? null;
}
