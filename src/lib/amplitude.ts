import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';

import appConfig from '../../app.json';
import {
  AMPLITUDE_API_ENDPOINT,
  AMPLITUDE_OFFLINE_QUEUE_CAP,
  AMPLITUDE_OFFLINE_QUEUE_KEY,
  AMPLITUDE_UTM_STORAGE_KEY,
  BILLING_EVENT_TYPES,
  buildAmplitudeHttpBody,
  createAmplitudeClient,
  DEFAULT_AMPLITUDE_API_KEY,
  isBillingTelemetryEvent,
  isExcludedAnalyticsEnvironment,
  parseIncomingUtmParams,
  resolveAmplitudeApiKey,
  resolveAmplitudeEnvironment,
  resolveBillingEnvironment,
  sanitizeEventProperties,
  sanitizeIncomingUtmParams,
  sanitizeUserProperties,
  WEB_AMPLITUDE_API_KEY,
  type AmplitudeAppEnv,
  type AmplitudeBuildType,
  type AmplitudeCommonProperties,
  type AmplitudeDeviceMetadata,
  type AmplitudeEnvironmentInput,
  type AmplitudeEventProperties,
  type AmplitudeInstallerSource,
  type AmplitudeUserProperties,
  type AnalyticsExclusionOptions,
  type BillingEnvironment,
  type IncomingUtmParams,
} from './amplitudeCore';
import {
  normalizePagePath,
  parseWebEntry,
  resolveWebEntry,
  WEB_ENTRY_STORAGE_KEY,
  type WebEntryContext,
} from './webPageContext';
import { pageSlugFromPath, webClientProperties } from './webClient';
import { getLang } from '../i18n/store';

export {
  AMPLITUDE_API_ENDPOINT,
  AMPLITUDE_OFFLINE_QUEUE_CAP,
  AMPLITUDE_OFFLINE_QUEUE_KEY,
  AMPLITUDE_UTM_STORAGE_KEY,
  BILLING_EVENT_TYPES,
  buildAmplitudeHttpBody,
  createAmplitudeClient,
  DEFAULT_AMPLITUDE_API_KEY,
  isBillingTelemetryEvent,
  isExcludedAnalyticsEnvironment,
  parseIncomingUtmParams,
  resolveAmplitudeApiKey,
  resolveAmplitudeEnvironment,
  resolveBillingEnvironment,
  sanitizeEventProperties,
  sanitizeIncomingUtmParams,
  sanitizeUserProperties,
  WEB_AMPLITUDE_API_KEY,
  type AmplitudeAppEnv,
  type AmplitudeBuildType,
  type AmplitudeCommonProperties,
  type AmplitudeDeviceMetadata,
  type AmplitudeEnvironmentInput,
  type AmplitudeEventProperties,
  type AmplitudeInstallerSource,
  type AmplitudeUserProperties,
  type AnalyticsExclusionOptions,
  type BillingEnvironment,
  type IncomingUtmParams,
};

function resolveLanguage(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en';
  } catch {
    return 'en';
  }
}

function resolveApiKey(): string {
  const envKey =
    typeof process !== 'undefined' && process.env
      ? process.env.EXPO_PUBLIC_AMPLITUDE_API_KEY
      : undefined;
  return resolveAmplitudeApiKey(Platform.OS, envKey);
}

function isCurrentEnvironmentExcluded(): boolean {
  const isDev = typeof __DEV__ !== 'undefined' && Boolean(__DEV__);
  const hostname =
    typeof window !== 'undefined' && window.location
      ? window.location.hostname
      : undefined;
  const webdriver =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as { webdriver?: boolean }).webdriver);
  const userAgent =
    typeof navigator !== 'undefined' ? navigator.userAgent : undefined;
  const forceSend =
    typeof process !== 'undefined' &&
    process.env?.EXPO_PUBLIC_AMPLITUDE_FORCE_SEND === '1';
  return isExcludedAnalyticsEnvironment({
    isDev,
    hostname,
    webdriver,
    userAgent,
    forceSend,
  });
}

let cachedWebSessionUtm: IncomingUtmParams | undefined;

/** 首触 UTM：同一会话内后来的 utm_* 不覆盖第一次的来源。 */
function resolveWebSessionUtm(): Record<string, unknown> | undefined {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return undefined;
  }
  if (cachedWebSessionUtm) {
    return cachedWebSessionUtm as Record<string, unknown>;
  }
  try {
    const raw = window.sessionStorage?.getItem(AMPLITUDE_UTM_STORAGE_KEY);
    const stored = raw ? sanitizeIncomingUtmParams(JSON.parse(raw)) : {};
    if (Object.keys(stored).length > 0) {
      cachedWebSessionUtm = stored;
      return stored as Record<string, unknown>;
    }
  } catch {
    /* ignore privacy mode / corrupted JSON */
  }
  const fromUrl = parseIncomingUtmParams(window.location?.search ?? '');
  if (Object.keys(fromUrl).length === 0) {
    return undefined;
  }
  cachedWebSessionUtm = fromUrl;
  try {
    window.sessionStorage?.setItem(AMPLITUDE_UTM_STORAGE_KEY, JSON.stringify(fromUrl));
  } catch {
    /* ignore privacy mode / storage write errors */
  }
  return fromUrl as Record<string, unknown>;
}

let cachedWebEntry: WebEntryContext | undefined;

/** 访客环境；内部测试构建（EXPO_PUBLIC_INTERNAL_TESTER）的标记不能被浏览器侧的 false 覆盖。 */
function webEnvironmentProperties(): Record<string, string | boolean> {
  const properties = webClientProperties();
  return 'is_internal_tester' in properties && readEnvFlag('EXPO_PUBLIC_INTERNAL_TESTER')
    ? { ...properties, is_internal_tester: true }
    : properties;
}

/**
 * Web 事件统一携带页面、会话入口与访客环境。必须在调用 log* 时同步取值：
 * 事件在队列里异步发送，等到发送时 URL 可能已经切走。Native 返回空对象。
 */
function webPageProperties(): Record<string, unknown> {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.location) {
    return {};
  }
  if (!cachedWebEntry) {
    try {
      cachedWebEntry =
        parseWebEntry(window.sessionStorage?.getItem(WEB_ENTRY_STORAGE_KEY)) ?? undefined;
    } catch {
      /* ignore privacy mode */
    }
  }
  if (!cachedWebEntry) {
    const utmSource = resolveWebSessionUtm()?.utm_source;
    cachedWebEntry = resolveWebEntry({
      pathname: window.location.pathname,
      referrer: typeof document !== 'undefined' ? document.referrer : '',
      hostname: window.location.hostname,
      utmSource: typeof utmSource === 'string' ? utmSource : undefined,
    });
    try {
      window.sessionStorage?.setItem(WEB_ENTRY_STORAGE_KEY, JSON.stringify(cachedWebEntry));
    } catch {
      /* ignore privacy mode / storage write errors */
    }
  }
  const pagePath = normalizePagePath(window.location.pathname);
  return {
    referrer_domain: 'direct',
    ...cachedWebEntry,
    ...webEnvironmentProperties(),
    app_lang: getLang(),
    page_path: pagePath,
    page_slug: pageSlugFromPath(pagePath),
  };
}

interface NativeRuntimeEnv {
  appVersion?: string;
  buildId?: string;
  buildType?: string;
  installerSource?: AmplitudeInstallerSource;
  isTestLab?: boolean;
  isAutomation?: boolean;
  deviceModel?: string;
  deviceBrand?: string;
  deviceManufacturer?: string;
  osVersion?: string;
}

let testLabCheckPromise: Promise<boolean> | null = null;
let nativeRuntimeEnvPromise: Promise<NativeRuntimeEnv | null> | null = null;

function getNativeRuntimeEnv(): Promise<NativeRuntimeEnv | null> {
  if (Platform.OS !== 'android') {
    return Promise.resolve(null);
  }
  if (!nativeRuntimeEnvPromise) {
    const mod = (
      NativeModules as {
        JobReminderModule?: {
          getRuntimeEnvironment?: () => Promise<NativeRuntimeEnv>;
          isFirebaseTestLab?: () => Promise<boolean>;
        };
      }
    ).JobReminderModule;
    if (mod && typeof mod.getRuntimeEnvironment === 'function') {
      nativeRuntimeEnvPromise = mod
        .getRuntimeEnvironment()
        .then((res) => (res && typeof res === 'object' ? res : null))
        .catch(() => null);
    } else {
      nativeRuntimeEnvPromise = Promise.resolve(null);
    }
  }
  return nativeRuntimeEnvPromise;
}

function isAndroidTestLab(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return Promise.resolve(false);
  }
  if (!testLabCheckPromise) {
    const mod = (
      NativeModules as {
        JobReminderModule?: {
          isFirebaseTestLab?: () => Promise<boolean>;
          getRuntimeEnvironment?: () => Promise<NativeRuntimeEnv>;
        };
      }
    ).JobReminderModule;
    if (!mod) {
      testLabCheckPromise = Promise.resolve(false);
    } else if (typeof mod.isFirebaseTestLab === 'function') {
      testLabCheckPromise = mod
        .isFirebaseTestLab()
        .then((res) => Boolean(res))
        .catch(() => false);
    } else {
      testLabCheckPromise = getNativeRuntimeEnv().then((env) => Boolean(env?.isTestLab));
    }
  }
  return testLabCheckPromise;
}

function readEnvFlag(name: string): boolean {
  const val = typeof process !== 'undefined' ? process.env?.[name]?.trim().toLowerCase() : undefined;
  return val === '1' || val === 'true';
}

function readEnvString(name: string): string | undefined {
  const val = typeof process !== 'undefined' ? process.env?.[name]?.trim() : undefined;
  return val && val.length > 0 ? val : undefined;
}

let cachedResolvedEnv: {
  common: AmplitudeCommonProperties;
  billing: BillingEnvironment;
  device?: AmplitudeDeviceMetadata;
} | null = null;

async function resolveCurrentAmplitudeEnvironment(): Promise<{
  common: AmplitudeCommonProperties;
  billing: BillingEnvironment;
  device?: AmplitudeDeviceMetadata;
}> {
  if (cachedResolvedEnv) {
    return cachedResolvedEnv;
  }
  const native = await getNativeRuntimeEnv();
  const isDev =
    native?.buildType === 'debug' ||
    (native?.buildType !== 'release' && typeof __DEV__ !== 'undefined' && Boolean(__DEV__));
  const hostname =
    typeof window !== 'undefined' && window.location ? window.location.hostname : undefined;
  const webdriver =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as { webdriver?: boolean }).webdriver);
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : undefined;
  const webBotOrHeadless = Boolean(
    userAgent && /Googlebot|Bingbot|HeadlessChrome|Playwright|Puppeteer/i.test(userAgent),
  );
  const isInternalTester =
    readEnvFlag('EXPO_PUBLIC_INTERNAL_TESTER') || webEnvironmentProperties().is_internal_tester === true;
  const isInternalBuildFlag =
    readEnvFlag('EXPO_PUBLIC_INTERNAL_BUILD') ||
    readEnvString('EXPO_PUBLIC_APP_ENV')?.toLowerCase() === 'internal';
  const defaultBuildId =
    Platform.OS === 'android'
      ? String(appConfig.expo.android.versionCode)
      : readEnvString('EXPO_PUBLIC_BUILD_ID') ?? `web-${appConfig.expo.android.versionCode}`;

  const common = resolveAmplitudeEnvironment({
    platform: Platform.OS,
    appVersion: native?.appVersion?.trim() || appConfig.expo.version,
    buildId: native?.buildId?.trim() || defaultBuildId,
    isDev,
    hostname,
    installerSource:
      Platform.OS === 'web'
        ? 'web'
        : (native?.installerSource ?? 'unknown'),
    isInternalTester,
    isInternalBuildFlag,
    isTestLab: Boolean(native?.isTestLab),
    isAutomation:
      Boolean(native?.isAutomation) ||
      webdriver ||
      webBotOrHeadless ||
      readEnvFlag('EXPO_PUBLIC_IS_AUTOMATION'),
  });
  const billing = resolveBillingEnvironment(common, {
    serverVerifiedPurchase: false,
  });
  const device: AmplitudeDeviceMetadata | undefined =
    Platform.OS === 'android' && native
      ? {
          ...(native.deviceModel?.trim() ? { device_model: native.deviceModel.trim() } : {}),
          ...(native.deviceBrand?.trim() ? { device_brand: native.deviceBrand.trim() } : {}),
          ...(native.deviceManufacturer?.trim()
            ? { device_manufacturer: native.deviceManufacturer.trim() }
            : {}),
          os_name: 'android',
          ...(native.osVersion?.trim() ? { os_version: native.osVersion.trim() } : {}),
        }
      : undefined;
  cachedResolvedEnv = { common, billing, device };
  return cachedResolvedEnv;
}

const client = createAmplitudeClient({
  storage: AsyncStorage,
  apiKey: resolveApiKey(),
  platform: Platform.OS,
  appVersion: appConfig.expo.version,
  language: resolveLanguage(),
  isExcluded: isCurrentEnvironmentExcluded,
  isExcludedAsync: isAndroidTestLab,
  defaultEventProperties: resolveWebSessionUtm,
  resolveEnvironment: resolveCurrentAmplitudeEnvironment,
});

/** 初始化 Amplitude（读取/生成匿名 device_id 与 session_id，刷新离线队列，原生冷启动发送 app_open）；静默容错。 */
export async function initAmplitude(): Promise<void> {
  resolveWebSessionUtm();
  const { is_internal_tester, is_automation } = webEnvironmentProperties();
  client.setUserProperties({ is_internal_tester, is_automation });
  await client.init();
  if (Platform.OS !== 'web') {
    void client.logEvent('app_open', {
      trigger_source: 'cold_start',
      platform: Platform.OS,
    });
  }
}

/** 切回前台时刷新离线队列；原生端若距上次活跃超过 30 分钟则补发 app_open。 */
export function handleAmplitudeForeground(): Promise<boolean> {
  return client.handleForeground(Platform.OS !== 'web', {
    platform: Platform.OS,
  });
}

/** 手动触发离线队列补传。 */
export function flushAmplitudeQueue(): Promise<boolean> {
  return client.flushQueue();
}

/** 更新内存态白名单 user_properties（仅允许 is_pro / unit_system / app_lang），后续事件自动携带。 */
export function setAmplitudeUserProperties(props: AmplitudeUserProperties): void {
  client.setUserProperties(props);
}

/** 上报事件到 Amplitude HTTP API v2；参数经过白名单清洗，静默容错。 */
export function logAmplitudeEvent(
  eventType: string,
  eventProperties?: Record<string, unknown>,
): void {
  void client.logEvent(eventType, { ...webPageProperties(), ...eventProperties });
}

/** 上报页面浏览事件；Web 端由导航状态传入 pagePath（onStateChange 时地址栏可能还没更新）。 */
export function logAmplitudeScreenView(screenName: string, pagePath?: string): void {
  void client.logScreenView(screenName, {
    ...webPageProperties(),
    ...(pagePath
      ? { page_path: normalizePagePath(pagePath), page_slug: pageSlugFromPath(normalizePagePath(pagePath)) }
      : {}),
  });
}

/** 首次成功计算时触发一次 activation_completed（本地持久化去重）。 */
export function trackAmplitudeActivationIfNeeded(
  eventProperties?: Record<string, unknown>,
): void {
  void client.markActivationIfNeeded({ ...webPageProperties(), ...eventProperties });
}
