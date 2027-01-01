import type { HistoryStorage } from './historyStore.ts';

export const AMPLITUDE_API_ENDPOINT = 'https://api2.amplitude.com/2/httpapi';
export const DEFAULT_AMPLITUDE_API_KEY = '4fab693935c6445c2df9ac357fc1f686';
export const WEB_AMPLITUDE_API_KEY = '8e0f0f58b4e02e2a2583aae77b8c8d9b';
export const AMPLITUDE_SESSION_TIMEOUT_MS = 30 * 60 * 1000;

export function resolveAmplitudeApiKey(platform: string, envKey?: string): string {
  const trimmedEnv = envKey?.trim();
  if (trimmedEnv) {
    return trimmedEnv;
  }
  if (platform === 'web') {
    return WEB_AMPLITUDE_API_KEY;
  }
  return DEFAULT_AMPLITUDE_API_KEY;
}

export const AMPLITUDE_DEVICE_ID_KEY = '@conduit_amplitude_device_id';
export const AMPLITUDE_SESSION_KEY = '@conduit_amplitude_session';
export const AMPLITUDE_ACTIVATED_KEY = '@conduit_amplitude_activated';
export const AMPLITUDE_UTM_STORAGE_KEY = '@conduit_amplitude_utm';
export const AMPLITUDE_OFFLINE_QUEUE_KEY = '@cbc_amp_offline_queue';
export const AMPLITUDE_OFFLINE_QUEUE_CAP = 100;

export interface IncomingUtmParams {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
}

const INCOMING_UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign'] as const;
const MAX_UTM_VALUE_LEN = 40;

function sanitizeUtmValue(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, MAX_UTM_VALUE_LEN);
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * 仅解析白名单入站 UTM（utm_source / utm_medium / utm_campaign），
 * 统一转为小写 `[a-z0-9_-]` 并截断至 40 字符，忽略其余参数（零 PII 风险）。
 */
export function parseIncomingUtmParams(search: string): IncomingUtmParams {
  const result: IncomingUtmParams = {};
  if (typeof search !== 'string' || search.trim().length === 0) {
    return result;
  }
  const withoutHash = search.split('#')[0] ?? '';
  const queryStart = withoutHash.indexOf('?');
  const rawQuery = queryStart >= 0 ? withoutHash.slice(queryStart + 1) : withoutHash;
  if (rawQuery.trim().length === 0) {
    return result;
  }
  try {
    const params = new URLSearchParams(rawQuery);
    for (const key of INCOMING_UTM_KEYS) {
      const value = params.get(key);
      if (value !== null) {
        const cleaned = sanitizeUtmValue(value);
        if (cleaned) {
          result[key] = cleaned;
        }
      }
    }
  } catch {
    return result;
  }
  return result;
}

/** 清洗从 sessionStorage 读回的 UTM 对象，确保仅包含合法白名单键值。 */
export function sanitizeIncomingUtmParams(raw: unknown): IncomingUtmParams {
  const result: IncomingUtmParams = {};
  if (!raw || typeof raw !== 'object') {
    return result;
  }
  const record = raw as Record<string, unknown>;
  for (const key of INCOMING_UTM_KEYS) {
    const cleaned = sanitizeUtmValue(record[key]);
    if (cleaned) {
      result[key] = cleaned;
    }
  }
  return result;
}

/** `[^u]` 排除 CUBOT 手机的真实用户。静态文章页在 gen-seo-pages.py 有同一份正则。 */
const BOT_USER_AGENT_PATTERN =
  /[^u]bot\b|crawl|spider|slurp|HeadlessChrome|Playwright|Puppeteer|PhantomJS|Google-|GoogleOther|Lighthouse|facebookexternalhit/i;

export interface AnalyticsExclusionOptions {
  isDev?: boolean;
  hostname?: string;
  webdriver?: boolean;
  userAgent?: string;
  forceSend?: boolean;
}

/**
 * 判断当前运行环境是否应屏蔽真实 Amplitude 上报（开发/预览/自动化/爬虫）。
 * `forceSend: true` 时强制放行。
 */
export function isExcludedAnalyticsEnvironment(opts?: AnalyticsExclusionOptions): boolean {
  if (!opts) return false;
  if (opts.forceSend === true) return false;
  if (opts.isDev === true) return true;
  const host = (opts.hostname ?? '').trim().toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.pages.dev')
  ) {
    return true;
  }
  if (opts.webdriver === true) return true;
  if (opts.userAgent && BOT_USER_AGENT_PATTERN.test(opts.userAgent)) {
    return true;
  }
  return false;
}

/** 严格事件属性白名单：禁止上传任何 PII、用户输入尺寸、历史记录或支付凭证。 */
const ALLOWED_EVENT_PROPERTY_KEYS = new Set<string>([
  'app_version',
  'build_id',
  'build_type',
  'app_env',
  'installer_source',
  'is_internal_tester',
  'is_internal_build',
  'is_test_lab',
  'is_automation',
  'billing_environment',
  'bend_type',
  'tool_name',
  'unit_system',
  'unit_mode',
  'platform',
  'screen_name',
  'from',
  'to',
  'trigger_source',
  'entry_point',
  'source',
  'outcome',
  'scene',
  'action',
  'calculator',
  'mode',
  'unit',
  'lang',
  'target',
  'page_slug',
  'page_path',
  'entry_source',
  'landing_path',
  'referrer_domain',
  'sku_status',
  'price_loaded',
  'pass_price_loaded',
  'plans_shown',
  'pro_experience',
  'has_alternative',
  'check_scope',
  'difference_shown',
  'selected_plan',
  'dismiss_method',
  'product_id',
  'failure_reason',
  'error_code',
  'billing_response',
  'stage',
  'trigger',
  'save_trigger',
  'activation_source',
  'load_ms',
  'attempt',
  'from_cache',
  'wait_ms',
  'delta_bucket',
  'has_personal_data',
  'has_hidden_history',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'cta_placement',
  'conduit_size',
  'os_family',
  'device_category',
  'app_lang',
  'is_internal_tester',
  'is_automation',
  'play_utm_source',
  'play_utm_medium',
  'play_utm_campaign',
  'play_utm_content',
]);

export type AmplitudeBuildType = 'debug' | 'release' | 'preview';
export type AmplitudeAppEnv = 'development' | 'internal' | 'preview' | 'production';
export type AmplitudeInstallerSource = 'google_play' | 'sideload' | 'other_store' | 'web' | 'unknown';
export type BillingEnvironment =
  | 'license_test_or_sandbox'
  | 'debug_mock'
  | 'production'
  | 'unknown';

export interface AmplitudeEnvironmentInput {
  platform: string;
  appVersion: string;
  buildId?: string;
  isDev?: boolean;
  hostname?: string;
  installerSource?: AmplitudeInstallerSource;
  isInternalTester?: boolean;
  isInternalBuildFlag?: boolean;
  isTestLab?: boolean;
  isAutomation?: boolean;
}

export interface AmplitudeCommonProperties {
  app_version: string;
  build_id: string;
  build_type: AmplitudeBuildType;
  app_env: AmplitudeAppEnv;
  installer_source: AmplitudeInstallerSource;
  is_internal_tester: boolean;
  is_internal_build: boolean;
  is_test_lab: boolean;
  is_automation: boolean;
}

export const BILLING_EVENT_TYPES: ReadonlySet<string> = new Set([
  'pro_plans_presented',
  'pro_details_opened',
  'pro_plan_selected',
  'pro_paywall_viewed',
  'pro_paywall_sku_loaded',
  'pro_paywall_price_status',
  'pro_paywall_dismissed',
  'pro_paywall_demo_interacted',
  'pro_preview_changed',
  'pro_buy_tapped',
  'pro_retry_tapped',
  'pro_checkout_started',
  'pro_purchase_result',
  'pro_restore_started',
  'pro_restore_result',
  'pro_entitlement_granted',
  'pro_next_step_started',
]);

export function isBillingTelemetryEvent(eventType: string): boolean {
  return BILLING_EVENT_TYPES.has(sanitizeEventType(eventType));
}

function isNonProdWebHost(hostname?: string): boolean {
  const host = (hostname ?? '').trim().toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.pages.dev')
  );
}

/**
 * 解析 9 个全量通用遥测属性：
 * - `app_version`（语义版本号）严格独立于 `build_id`（versionCode / build id）；
 * - `is_internal_tester` 仅认显式标志，绝不猜测。
 */
export function resolveAmplitudeEnvironment(
  input: AmplitudeEnvironmentInput,
): AmplitudeCommonProperties {
  const host = (input.hostname ?? '').trim().toLowerCase();
  const isPreviewHost = input.platform === 'web' && host.endsWith('.pages.dev');
  const buildType: AmplitudeBuildType = input.isDev
    ? 'debug'
    : isPreviewHost
      ? 'preview'
      : 'release';

  const installerSource: AmplitudeInstallerSource =
    input.platform === 'web' ? 'web' : (input.installerSource ?? 'unknown');

  const isInternalTester = input.isInternalTester === true;
  const isTestLab = input.platform === 'web' ? false : input.isTestLab === true;
  const isAutomation = input.isAutomation === true;
  const isInternalBuild = Boolean(
    input.isDev ||
      input.isInternalBuildFlag ||
      isInternalTester ||
      (input.platform === 'web' && isNonProdWebHost(host)),
  );

  let appEnv: AmplitudeAppEnv;
  if (buildType === 'debug') {
    appEnv = 'development';
  } else if (buildType === 'preview') {
    appEnv = 'preview';
  } else if (isInternalBuild || isTestLab || isAutomation) {
    appEnv = 'internal';
  } else {
    appEnv = 'production';
  }

  const appVersion = input.appVersion.trim() || 'unknown';
  const rawBuildId = input.buildId?.trim();
  const buildId = rawBuildId && rawBuildId.length > 0 ? rawBuildId : 'unknown';

  return {
    app_version: appVersion,
    build_id: buildId,
    build_type: buildType,
    app_env: appEnv,
    installer_source: installerSource,
    is_internal_tester: isInternalTester,
    is_internal_build: isInternalBuild,
    is_test_lab: isTestLab,
    is_automation: isAutomation,
  };
}

/**
 * 解析 `billing_environment`（仅用于 paywall/price/checkout/restore/entitlement 事件）：
 * - mock 网关 -> `debug_mock`
 * - debug / internal / tester / test_lab / automation / 非 Play 原生侧载 -> `license_test_or_sandbox`
 * - 服务端已验证（Play Developer API purchaseType == 0）-> `production`
 * - 无服务端验证的客户端 Google Play Release -> `unknown`（绝不把测试单盲算真实收入）
 */
export function resolveBillingEnvironment(
  env: AmplitudeCommonProperties,
  options?: { isMockBilling?: boolean; serverVerifiedPurchase?: boolean },
): BillingEnvironment {
  if (options?.isMockBilling === true) {
    return 'debug_mock';
  }
  if (
    env.build_type === 'debug' ||
    env.is_internal_build ||
    env.is_internal_tester ||
    env.is_test_lab ||
    env.is_automation ||
    (env.installer_source !== 'google_play' && env.installer_source !== 'web')
  ) {
    return 'license_test_or_sandbox';
  }
  if (options?.serverVerifiedPurchase === true) {
    return 'production';
  }
  return 'unknown';
}

/** 严格用户属性白名单：仅允许低基数状态维度，禁止上传任何 PII、尺寸或收据。 */
const ALLOWED_USER_PROPERTY_KEYS = new Set<string>([
  'is_pro',
  'unit_system',
  'app_lang',
  'is_internal_tester',
  'is_automation',
]);

const MAX_STRING_VALUE_LEN = 100;
const MAX_EVENT_TYPE_LEN = 64;

export type AmplitudePrimitive = string | number | boolean;
export type AmplitudeEventProperties = Record<string, AmplitudePrimitive | undefined>;
export type AmplitudeUserProperties = Record<string, AmplitudePrimitive | undefined>;

export interface AmplitudeDeviceMetadata {
  device_model?: string;
  device_brand?: string;
  device_manufacturer?: string;
  os_name?: string;
  os_version?: string;
}

export interface AmplitudeEventPayload {
  device_id: string;
  session_id: number;
  event_type: string;
  time: number;
  platform: string;
  app_version: string;
  language: string;
  ip: '$remote';
  device_model?: string;
  device_brand?: string;
  device_manufacturer?: string;
  os_name?: string;
  os_version?: string;
  event_properties?: Record<string, AmplitudePrimitive>;
  user_properties?: Record<string, AmplitudePrimitive>;
}

export interface AmplitudeHttpBody {
  api_key: string;
  events: AmplitudeEventPayload[];
}

export interface AmplitudeSessionState {
  sessionId: number;
  lastActiveAt: number;
}

export interface AmplitudeClientDeps {
  storage: HistoryStorage;
  fetchFn?: typeof fetch;
  now?: () => number;
  apiKey?: string;
  platform?: string;
  appVersion?: string;
  language?: string;
  uuid?: () => string;
  isExcluded?: () => boolean;
  isExcludedAsync?: () => Promise<boolean>;
  defaultEventProperties?: () => Record<string, unknown> | undefined;
  resolveEnvironment?: () =>
    | Promise<{ common: AmplitudeCommonProperties; billing: BillingEnvironment; device?: AmplitudeDeviceMetadata }>
    | { common: AmplitudeCommonProperties; billing: BillingEnvironment; device?: AmplitudeDeviceMetadata };
}

export function generateAnonymousDeviceId(): string {
  const cryptoObj = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  const segment = (len: number) =>
    Array.from({ length: len }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${segment(8)}-${segment(4)}-4${segment(3)}-${((8 + Math.floor(Math.random() * 4)).toString(16))}${segment(3)}-${segment(12)}`;
}

export function sanitizeEventType(eventType: string): string {
  const cleaned = String(eventType ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_.-]/g, '_')
    .slice(0, MAX_EVENT_TYPE_LEN);
  return cleaned || 'unknown_event';
}

function sanitizeWhitelistedProperties(
  props: Record<string, unknown> | undefined,
  allowedKeys: ReadonlySet<string>,
): Record<string, AmplitudePrimitive> | undefined {
  if (!props || typeof props !== 'object') {
    return undefined;
  }
  const result: Record<string, AmplitudePrimitive> = {};
  let count = 0;
  for (const [key, value] of Object.entries(props)) {
    if (!allowedKeys.has(key)) continue;
    if (value === undefined || value === null) continue;
    if (typeof value === 'string') {
      const trimmed = value.trim().slice(0, MAX_STRING_VALUE_LEN);
      if (trimmed.length > 0) {
        result[key] = trimmed;
        count += 1;
      }
    } else if (typeof value === 'number') {
      if (Number.isFinite(value)) {
        result[key] = value;
        count += 1;
      }
    } else if (typeof value === 'boolean') {
      result[key] = value;
      count += 1;
    }
  }
  return count > 0 ? result : undefined;
}

/** 仅保留白名单内的事件字段与安全原始值，截断超长字符串。 */
export function sanitizeEventProperties(
  props?: Record<string, unknown>,
): Record<string, AmplitudePrimitive> | undefined {
  return sanitizeWhitelistedProperties(props, ALLOWED_EVENT_PROPERTY_KEYS);
}

/** 仅保留白名单内的用户属性字段（is_pro / unit_system / app_lang），禁止 PII。 */
export function sanitizeUserProperties(
  props?: Record<string, unknown>,
): Record<string, AmplitudePrimitive> | undefined {
  return sanitizeWhitelistedProperties(props, ALLOWED_USER_PROPERTY_KEYS);
}

export function parseSessionState(raw: string | null, currentTime: number): AmplitudeSessionState {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<AmplitudeSessionState>;
      if (
        typeof parsed.sessionId === 'number' &&
        Number.isFinite(parsed.sessionId) &&
        typeof parsed.lastActiveAt === 'number' &&
        Number.isFinite(parsed.lastActiveAt) &&
        currentTime - parsed.lastActiveAt <= AMPLITUDE_SESSION_TIMEOUT_MS &&
        currentTime >= parsed.lastActiveAt - 60_000
      ) {
        return { sessionId: parsed.sessionId, lastActiveAt: currentTime };
      }
    } catch {
      /* ignore corrupted session state */
    }
  }
  return { sessionId: currentTime, lastActiveAt: currentTime };
}

export function buildAmplitudeHttpBody(params: {
  apiKey: string;
  deviceId: string;
  sessionId: number;
  eventType: string;
  time: number;
  platform: string;
  appVersion: string;
  language: string;
  device?: AmplitudeDeviceMetadata;
  eventProperties?: Record<string, unknown>;
  userProperties?: Record<string, unknown>;
}): AmplitudeHttpBody {
  const sanitizedProps = sanitizeEventProperties(params.eventProperties);
  const sanitizedUserProps = sanitizeUserProperties(params.userProperties);
  const dev = params.device;
  const event: AmplitudeEventPayload = {
    device_id: params.deviceId,
    session_id: params.sessionId,
    event_type: sanitizeEventType(params.eventType),
    time: params.time,
    platform: params.platform,
    app_version: params.appVersion,
    language: params.language,
    ip: '$remote',
    ...(dev?.device_model ? { device_model: dev.device_model } : {}),
    ...(dev?.device_brand ? { device_brand: dev.device_brand } : {}),
    ...(dev?.device_manufacturer ? { device_manufacturer: dev.device_manufacturer } : {}),
    ...(dev?.os_name ? { os_name: dev.os_name } : {}),
    ...(dev?.os_version ? { os_version: dev.os_version } : {}),
    ...(sanitizedProps ? { event_properties: sanitizedProps } : {}),
    ...(sanitizedUserProps ? { user_properties: sanitizedUserProps } : {}),
  };
  return {
    api_key: params.apiKey,
    events: [event],
  };
}

function isOfflineQueueEvent(value: unknown): value is AmplitudeEventPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.device_id === 'string' &&
    typeof record.session_id === 'number' &&
    Number.isFinite(record.session_id) &&
    typeof record.event_type === 'string' &&
    typeof record.time === 'number' &&
    Number.isFinite(record.time) &&
    typeof record.platform === 'string' &&
    typeof record.app_version === 'string' &&
    typeof record.language === 'string'
  );
}

export function parseOfflineQueue(raw: string | null): AmplitudeEventPayload[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(isOfflineQueueEvent).map((ev) => ({
      ...ev,
      ip: '$remote' as const,
    }));
    return valid.slice(-AMPLITUDE_OFFLINE_QUEUE_CAP);
  } catch {
    return [];
  }
}

export function createAmplitudeClient(deps: AmplitudeClientDeps) {
  const now = deps.now ?? Date.now;
  const fetchFn = deps.fetchFn ?? (typeof fetch === 'function' ? fetch : undefined);
  const apiKey = (deps.apiKey ?? '').trim() || DEFAULT_AMPLITUDE_API_KEY;
  const platform = deps.platform ?? 'unknown';
  const appVersion = deps.appVersion ?? 'unknown';
  const language = deps.language ?? 'en';
  const uuid = deps.uuid ?? generateAnonymousDeviceId;
  const checkExcluded = async (): Promise<boolean> => {
    if (deps.isExcluded) {
      try {
        if (deps.isExcluded()) return true;
      } catch {
        /* ignore */
      }
    }
    if (deps.isExcludedAsync) {
      try {
        if (await deps.isExcludedAsync()) return true;
      } catch {
        /* ignore */
      }
    }
    return false;
  };
  const resolveDefaultEventProperties = (): Record<string, unknown> | undefined => {
    if (!deps.defaultEventProperties) return undefined;
    try {
      const defaults = deps.defaultEventProperties();
      return defaults && typeof defaults === 'object' ? defaults : undefined;
    } catch {
      return undefined;
    }
  };

  let deviceId: string | null = null;
  let session: AmplitudeSessionState | null = null;
  let activated: boolean | null = null;
  let userProperties: Record<string, AmplitudePrimitive> = {};
  let queue: Promise<void> = Promise.resolve();

  function serialize<T>(op: () => Promise<T>): Promise<T> {
    const next = queue.then(op);
    queue = next.then(() => undefined, () => undefined);
    return next;
  }

  async function ensureDeviceAndSession(currentTime: number): Promise<{ deviceId: string; sessionId: number }> {
    if (!deviceId) {
      try {
        const stored = await deps.storage.getItem(AMPLITUDE_DEVICE_ID_KEY);
        if (stored && stored.trim().length >= 8) {
          deviceId = stored.trim();
        }
      } catch {
        /* ignore storage read errors */
      }
      if (!deviceId) {
        deviceId = uuid();
        try {
          await deps.storage.setItem(AMPLITUDE_DEVICE_ID_KEY, deviceId);
        } catch {
          /* ignore storage write errors */
        }
      }
    }

    if (!session) {
      let rawSession: string | null = null;
      try {
        rawSession = await deps.storage.getItem(AMPLITUDE_SESSION_KEY);
      } catch {
        /* ignore */
      }
      session = parseSessionState(rawSession, currentTime);
    } else if (currentTime - session.lastActiveAt > AMPLITUDE_SESSION_TIMEOUT_MS) {
      session = { sessionId: currentTime, lastActiveAt: currentTime };
    } else {
      session = { sessionId: session.sessionId, lastActiveAt: currentTime };
    }

    try {
      await deps.storage.setItem(AMPLITUDE_SESSION_KEY, JSON.stringify(session));
    } catch {
      /* ignore */
    }

    return { deviceId, sessionId: session.sessionId };
  }

  async function loadOfflineQueue(): Promise<AmplitudeEventPayload[]> {
    try {
      const raw = await deps.storage.getItem(AMPLITUDE_OFFLINE_QUEUE_KEY);
      return parseOfflineQueue(raw);
    } catch {
      return [];
    }
  }

  async function saveOfflineQueue(items: AmplitudeEventPayload[]): Promise<void> {
    try {
      if (items.length === 0) {
        await deps.storage.removeItem(AMPLITUDE_OFFLINE_QUEUE_KEY);
      } else {
        await deps.storage.setItem(
          AMPLITUDE_OFFLINE_QUEUE_KEY,
          JSON.stringify(items.slice(-AMPLITUDE_OFFLINE_QUEUE_CAP)),
        );
      }
    } catch {
      /* ignore storage errors */
    }
  }

  async function sendBatch(events: AmplitudeEventPayload[]): Promise<boolean> {
    if (!fetchFn || !apiKey || events.length === 0) return false;
    try {
      const payload = JSON.stringify({ api_key: apiKey, events });
      const response = await fetchFn(AMPLITUDE_API_ENDPOINT, {
        method: 'POST',
        // 离开页面时发出的请求也要送达（Native 忽略该项）；浏览器限制 keepalive 正文 64 KB，补传大队列时关闭。
        keepalive: payload.length < 30_000,
        headers: {
          'Content-Type': 'application/json',
          Accept: '*/*',
        },
        body: payload,
      });
      return Boolean(response && response.ok);
    } catch {
      return false;
    }
  }

  async function flushQueueInternal(): Promise<boolean> {
    if (await checkExcluded()) return false;
    if (!fetchFn || !apiKey) return false;
    const queued = await loadOfflineQueue();
    if (queued.length === 0) return true;
    const ok = await sendBatch(queued);
    if (ok) {
      await saveOfflineQueue([]);
    }
    return ok;
  }

  async function hasSessionExpiredForResume(currentTime: number): Promise<boolean> {
    let lastActive: number | null = session ? session.lastActiveAt : null;
    if (lastActive === null) {
      try {
        const raw = await deps.storage.getItem(AMPLITUDE_SESSION_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<AmplitudeSessionState>;
          if (typeof parsed.lastActiveAt === 'number' && Number.isFinite(parsed.lastActiveAt)) {
            lastActive = parsed.lastActiveAt;
          }
        }
      } catch {
        /* ignore */
      }
    }
    if (lastActive === null) return true;
    return currentTime - lastActive > AMPLITUDE_SESSION_TIMEOUT_MS;
  }

  async function sendEventInternal(eventType: string, eventProperties?: Record<string, unknown>): Promise<boolean> {
    if (await checkExcluded()) return false;
    const currentTime = now();
    const { deviceId: resolvedDeviceId, sessionId } = await ensureDeviceAndSession(currentTime);
    const defaultProps = resolveDefaultEventProperties();
    let envDefaults: Record<string, unknown> | undefined;
    let deviceMeta: AmplitudeDeviceMetadata | undefined;
    if (deps.resolveEnvironment) {
      try {
        const resolved = await deps.resolveEnvironment();
        deviceMeta = resolved.device;
        envDefaults = {
          ...resolved.common,
          ...(isBillingTelemetryEvent(eventType) ? { billing_environment: resolved.billing } : {}),
        };
      } catch {
        envDefaults = undefined;
      }
    }
    let mergedEventProperties: Record<string, unknown> | undefined;
    if (envDefaults || defaultProps || eventProperties) {
      mergedEventProperties = {
        ...(envDefaults ?? {}),
        ...(defaultProps ?? {}),
      };
      if (eventProperties) {
        for (const [key, value] of Object.entries(eventProperties)) {
          if (value !== undefined) {
            mergedEventProperties[key] = value;
          }
        }
      }
      if (deps.resolveEnvironment && !isBillingTelemetryEvent(eventType)) {
        delete mergedEventProperties.billing_environment;
      }
    }
    const body = buildAmplitudeHttpBody({
      apiKey,
      deviceId: resolvedDeviceId,
      sessionId,
      eventType,
      time: currentTime,
      platform,
      appVersion,
      language,
      device: deviceMeta,
      eventProperties: mergedEventProperties,
      userProperties: Object.keys(userProperties).length > 0 ? userProperties : undefined,
    });
    const event = body.events[0];
    const queued = await loadOfflineQueue();
    if (!fetchFn || !apiKey) {
      await saveOfflineQueue([...queued, event]);
      return false;
    }
    const batch = queued.length > 0 ? [...queued, event] : [event];
    const ok = await sendBatch(batch);
    if (ok) {
      if (queued.length > 0) {
        await saveOfflineQueue([]);
      }
      return true;
    }
    await saveOfflineQueue(batch);
    return false;
  }

  return {
    init(): Promise<void> {
      return serialize(async () => {
        if (await checkExcluded()) return;
        await ensureDeviceAndSession(now());
        await flushQueueInternal();
      }).catch(() => undefined);
    },
    flushQueue(): Promise<boolean> {
      return serialize(() => flushQueueInternal()).catch(() => false);
    },
    handleForeground(emitResumeAppOpen = false, eventProperties?: Record<string, unknown>): Promise<boolean> {
      return serialize(async () => {
        if (await checkExcluded()) return false;
        const currentTime = now();
        const expired = emitResumeAppOpen ? await hasSessionExpiredForResume(currentTime) : false;
        const flushed = await flushQueueInternal();
        if (emitResumeAppOpen && expired) {
          return sendEventInternal('app_open', {
            trigger_source: 'session_resume',
            ...eventProperties,
          });
        }
        return flushed;
      }).catch(() => false);
    },
    setUserProperties(props?: Record<string, unknown>): void {
      const sanitized = sanitizeUserProperties(props);
      if (sanitized) {
        userProperties = { ...userProperties, ...sanitized };
      }
    },
    logEvent(eventType: string, eventProperties?: Record<string, unknown>): Promise<boolean> {
      return serialize(() => sendEventInternal(eventType, eventProperties)).catch(() => false);
    },
    logScreenView(screenName: string, eventProperties?: Record<string, unknown>): Promise<boolean> {
      return serialize(() =>
        sendEventInternal('screen_view', { ...eventProperties, screen_name: screenName }),
      ).catch(() => false);
    },
    markActivationIfNeeded(eventProperties?: Record<string, unknown>): Promise<boolean> {
      return serialize(async () => {
        if (await checkExcluded()) return false;
        if (activated === true) return false;
        if (activated === null) {
          try {
            const flag = await deps.storage.getItem(AMPLITUDE_ACTIVATED_KEY);
            if (flag === '1') {
              activated = true;
              return false;
            }
          } catch {
            /* proceed best-effort */
          }
        }
        activated = true;
        try {
          await deps.storage.setItem(AMPLITUDE_ACTIVATED_KEY, '1');
        } catch {
          /* ignore */
        }
        return sendEventInternal('activation_completed', eventProperties);
      }).catch(() => false);
    },
  };
}
