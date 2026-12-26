/**
 * Web 访客环境识别（不依赖 react-native，可被 node --test 直接 import）。
 *
 * - `os_family` / `device_category`：Amplitude HTTP API 不解析 UA，必须自己带；
 * - iOS：没有 iOS 版 App，不展示任何商店引导，Pro 功能在网页端全部免费；
 * - 内部流量：`?internal=1` 记到 localStorage，之后的事件都带 is_internal_tester；`?internal=0` 清除；
 * - 自动化：能确认的爬虫直接不上报（amplitudeCore），只有可疑信号的照常上报并标 is_automation。
 *
 * 静态文章页的同名逻辑在 scripts/gen-seo-pages.py AMPLITUDE_TEMPLATE，
 * src/seo/staticPages.test.ts 会比对两边输出。
 */

export type OsFamily = 'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'other';
export type DeviceCategory = 'mobile' | 'tablet' | 'desktop';

export const INTERNAL_TESTER_STORAGE_KEY = '@conduit_internal_tester';

export function resolveOsFamily(userAgent: string, maxTouchPoints = 0): OsFamily {
  if (/android/i.test(userAgent)) return 'android';
  if (/iphone|ipad|ipod/i.test(userAgent)) return 'ios';
  if (/windows/i.test(userAgent)) return 'windows';
  // iPadOS 13+ 的 Safari 默认伪装成 Mac，只能靠触点数区分。
  if (/macintosh|mac os x/i.test(userAgent)) return maxTouchPoints > 1 ? 'ios' : 'macos';
  if (/linux|cros|x11/i.test(userAgent)) return 'linux';
  return 'other';
}

export function resolveDeviceCategory(userAgent: string, maxTouchPoints = 0): DeviceCategory {
  const os = resolveOsFamily(userAgent, maxTouchPoints);
  if (os === 'ios') return /iphone|ipod/i.test(userAgent) ? 'mobile' : 'tablet';
  if (os === 'android') return /mobile/i.test(userAgent) ? 'mobile' : 'tablet';
  return 'desktop';
}

/** URL 参数优先，其次读已保存的标记。 */
export function resolveInternalTester(search: string, stored: string | null): boolean {
  const match = /[?&]internal=([01])(?:&|#|$)/.exec(search);
  return match ? match[1] === '1' : stored === '1';
}

export interface AutomationSignals {
  languageCount?: number;
  outerWidth?: number;
  outerHeight?: number;
  /** 当前正在分发的点击事件；脚本触发的点击 isTrusted 为 false。 */
  event?: { type?: string; isTrusted?: boolean };
}

export function looksAutomated(signals: AutomationSignals): boolean {
  return (
    signals.languageCount === 0 ||
    (signals.outerWidth === 0 && signals.outerHeight === 0) ||
    (signals.event?.type === 'click' && signals.event.isTrusted === false)
  );
}

/** 页面标识：首页为 home，其余去掉首尾斜杠与 `/es` 前缀（语言看 app_lang）。 */
export function pageSlugFromPath(pagePath: string): string {
  return pagePath.replace(/^\/es(?=\/|$)/, '').replace(/^\/+|\/+$/g, '') || 'home';
}

/** RN 原生端没有 document，借此与浏览器区分。 */
function isBrowser(): boolean {
  return typeof document !== 'undefined' && typeof navigator !== 'undefined';
}

/** 当前是否为 iPhone / iPad 上的网页访客；原生 App 恒为 false。 */
export function isIosWeb(): boolean {
  return isBrowser() && resolveOsFamily(navigator.userAgent, navigator.maxTouchPoints) === 'ios';
}

let internalTester: boolean | undefined;

function isInternalTester(): boolean {
  if (internalTester !== undefined) return internalTester;
  const search = window.location?.search ?? '';
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(INTERNAL_TESTER_STORAGE_KEY);
  } catch {
    /* 隐私模式：只看 URL */
  }
  internalTester = resolveInternalTester(search, stored);
  try {
    if (internalTester) window.localStorage.setItem(INTERNAL_TESTER_STORAGE_KEY, '1');
    else if (stored !== null) window.localStorage.removeItem(INTERNAL_TESTER_STORAGE_KEY);
  } catch {
    /* 写失败时标记只在本页有效 */
  }
  return internalTester;
}

/** 每个 Web 事件都带的环境属性；原生端返回空对象。 */
export function webClientProperties(): Record<string, string | boolean> {
  if (!isBrowser() || typeof window === 'undefined') return {};
  const { userAgent, maxTouchPoints } = navigator;
  return {
    os_family: resolveOsFamily(userAgent, maxTouchPoints),
    device_category: resolveDeviceCategory(userAgent, maxTouchPoints),
    is_internal_tester: isInternalTester(),
    is_automation: looksAutomated({
      languageCount: navigator.languages?.length,
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight,
      event: window.event,
    }),
  };
}
