import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import appConfig from '../../app.json';
import {
  AMPLITUDE_API_ENDPOINT,
  AMPLITUDE_UTM_STORAGE_KEY,
  buildAmplitudeHttpBody,
  createAmplitudeClient,
  DEFAULT_AMPLITUDE_API_KEY,
  isExcludedAnalyticsEnvironment,
  parseIncomingUtmParams,
  resolveAmplitudeApiKey,
  sanitizeEventProperties,
  sanitizeIncomingUtmParams,
  sanitizeUserProperties,
  WEB_AMPLITUDE_API_KEY,
  type AmplitudeEventProperties,
  type AmplitudeUserProperties,
  type AnalyticsExclusionOptions,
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
  AMPLITUDE_UTM_STORAGE_KEY,
  buildAmplitudeHttpBody,
  createAmplitudeClient,
  DEFAULT_AMPLITUDE_API_KEY,
  isExcludedAnalyticsEnvironment,
  parseIncomingUtmParams,
  resolveAmplitudeApiKey,
  sanitizeEventProperties,
  sanitizeIncomingUtmParams,
  sanitizeUserProperties,
  WEB_AMPLITUDE_API_KEY,
  type AmplitudeEventProperties,
  type AmplitudeUserProperties,
  type AnalyticsExclusionOptions,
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
    ...webClientProperties(),
    app_lang: getLang(),
    page_path: pagePath,
    page_slug: pageSlugFromPath(pagePath),
  };
}

const client = createAmplitudeClient({
  storage: AsyncStorage,
  apiKey: resolveApiKey(),
  platform: Platform.OS,
  appVersion: appConfig.expo.version,
  language: resolveLanguage(),
  isExcluded: isCurrentEnvironmentExcluded,
  defaultEventProperties: resolveWebSessionUtm,
});

/** 初始化 Amplitude（读取/生成匿名 device_id 与 session_id）；静默容错。 */
export function initAmplitude(): Promise<void> {
  resolveWebSessionUtm();
  const { is_internal_tester, is_automation } = webClientProperties();
  client.setUserProperties({ is_internal_tester, is_automation });
  return client.init();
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
