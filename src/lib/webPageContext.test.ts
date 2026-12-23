import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { sanitizeEventProperties } from './amplitudeCore.ts';
import { normalizePagePath, parseWebEntry, resolveWebEntry } from './webPageContext.ts';

test('normalizePagePath：去掉 query / hash 并统一尾斜杠', () => {
  assert.equal(normalizePagePath('/offset?heightText=6#x'), '/offset/');
  assert.equal(normalizePagePath('/es/stub-up/'), '/es/stub-up/');
  assert.equal(normalizePagePath('/privacy.html'), '/privacy.html');
  assert.equal(normalizePagePath(''), '/');
  assert.equal(normalizePagePath(undefined), '/');
});

test('resolveWebEntry：UTM 优先，其次按来源域名归类，且只保留域名', () => {
  const at = (referrer: string, utmSource?: string) =>
    resolveWebEntry({ pathname: '/offset', hostname: 'bendcalc.wattflow.net', referrer, utmSource });
  assert.deepEqual(at(''), { entry_source: 'direct', landing_path: '/offset/' });
  assert.deepEqual(at('https://www.google.co.uk/search?q=secret'), {
    entry_source: 'google',
    landing_path: '/offset/',
    referrer_domain: 'www.google.co.uk',
  });
  assert.equal(at('https://www.google.com/', 'youtube_shorts').entry_source, 'youtube_shorts');
  assert.equal(at('android-app://com.google.android.googlequicksearchbox/').entry_source, 'google');
  assert.equal(at('https://chatgpt.com/').entry_source, 'chatgpt');
  assert.equal(at('https://bendcalc.wattflow.net/').entry_source, 'internal');
  assert.equal(at('https://notbing.com/').entry_source, 'referral');
});

test('parseWebEntry：损坏数据返回 null，忽略多余字段', () => {
  assert.equal(parseWebEntry(null), null);
  assert.equal(parseWebEntry('{bad'), null);
  assert.equal(parseWebEntry('null'), null);
  assert.equal(parseWebEntry('{"entry_source":"google"}'), null);
  assert.deepEqual(parseWebEntry('{"entry_source":"google","landing_path":"/","email":"x"}'), {
    entry_source: 'google',
    landing_path: '/',
  });
});

test('归因属性在 Amplitude 白名单内', () => {
  const props = {
    page_path: '/offset/',
    entry_source: 'google',
    landing_path: '/',
    referrer_domain: 'www.google.com',
  };
  assert.deepEqual(sanitizeEventProperties(props), props);
});

test('SEO 工具页的计算埋点跟随显示结果，不能退回只认 committed', () => {
  const dir = fileURLToPath(new URL('../screens/seoTools/', import.meta.url).href);
  const screens = readdirSync(dir).filter((name) => /^[a-z]\w*ToolScreen\.tsx$/.test(name));
  assert.equal(screens.length, 10);
  for (const name of screens) {
    const source = readFileSync(`${dir}${name}`, 'utf8');
    const call = source.slice(source.indexOf('useSeoAmplitudeCalculation({'));
    assert.match(call.slice(0, 250), /signature: resultSignature/, name);
  }
});
