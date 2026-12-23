/**
 * Web 端事件的页面与入口归因（纯函数，可被 node --test 直接 import）。
 *
 * - `page_path`：事件发生时的路径，已去掉 query / hash（可能带用户输入）；
 * - `entry_source` / `landing_path` / `referrer_domain`：会话首次落地时确定，
 *   存 sessionStorage，静态文章页与 SPA 共用同一个 key。
 *
 * 静态文章页的同名逻辑在 scripts/gen-seo-pages.py AMPLITUDE_TEMPLATE，改动需同步。
 */

export const WEB_ENTRY_STORAGE_KEY = '@conduit_amplitude_entry';

export interface WebEntryContext {
  entry_source: string;
  landing_path: string;
  referrer_domain?: string;
}

const MAX_VALUE_LEN = 100;

const REFERRER_SOURCES: ReadonlyArray<readonly [RegExp, string]> = [
  [/(^|\.)google\./, 'google'],
  [/(^|\.)bing\.com$/, 'bing'],
  [/(^|\.)duckduckgo\.com$/, 'duckduckgo'],
  [/(^|\.)yahoo\./, 'yahoo'],
  [/(^|\.)(chatgpt|openai)\.com$/, 'chatgpt'],
  [/(^|\.)perplexity\.ai$/, 'perplexity'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)reddit\.com$/, 'reddit'],
  [/(^|\.)facebook\.com$/, 'facebook'],
];

/** 去掉 query / hash，并统一补尾斜杠：`/offset?x=1` → `/offset/`。 */
export function normalizePagePath(path: string | undefined): string {
  const pathname = (path ?? '').split(/[?#]/)[0] || '/';
  const rooted = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const withSlash =
    rooted.endsWith('/') || rooted.endsWith('.html') ? rooted : `${rooted}/`;
  return withSlash.slice(0, MAX_VALUE_LEN);
}

/** 只取来源域名，不保留完整 URL。 */
function referrerHost(referrer: string | undefined): string {
  const match = /^[a-z-]+:\/\/([^/?#:]+)/i.exec((referrer ?? '').trim());
  return match ? match[1].toLowerCase().slice(0, MAX_VALUE_LEN) : '';
}

/** 入口来源：UTM 优先，其次按来源域名归类，无来源记 direct。 */
export function resolveWebEntry(input: {
  pathname?: string;
  referrer?: string;
  hostname?: string;
  utmSource?: string;
}): WebEntryContext {
  const host = referrerHost(input.referrer);
  let source = 'direct';
  if (input.utmSource) {
    source = input.utmSource;
  } else if (host && host === (input.hostname ?? '').toLowerCase()) {
    source = 'internal';
  } else if (host.startsWith('com.google.')) {
    // Android App 来源：android-app://com.google.android.googlequicksearchbox
    source = 'google';
  } else if (host) {
    source = REFERRER_SOURCES.find(([pattern]) => pattern.test(host))?.[1] ?? 'referral';
  }
  return {
    entry_source: source,
    landing_path: normalizePagePath(input.pathname),
    ...(host ? { referrer_domain: host } : {}),
  };
}

/** 读回 sessionStorage 里的入口；格式不对时返回 null，由调用方重新解析。 */
export function parseWebEntry(raw: string | null | undefined): WebEntryContext | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<WebEntryContext> | null;
    if (typeof parsed?.entry_source !== 'string' || typeof parsed.landing_path !== 'string') {
      return null;
    }
    return {
      entry_source: parsed.entry_source,
      landing_path: parsed.landing_path,
      ...(typeof parsed.referrer_domain === 'string'
        ? { referrer_domain: parsed.referrer_domain }
        : {}),
    };
  } catch {
    return null;
  }
}
