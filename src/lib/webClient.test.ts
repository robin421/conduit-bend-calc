import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isIosWeb,
  looksAutomated,
  pageSlugFromPath,
  resolveDeviceCategory,
  resolveInternalTester,
  resolveOsFamily,
} from './webClient.ts';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

test('resolveOsFamily / resolveDeviceCategory：常见设备', () => {
  const cases: Array<[string, number, string, string]> = [
    ['Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile Safari/537.36', 5, 'android', 'mobile'],
    ['Mozilla/5.0 (Linux; Android 14; SM-X710) Chrome/120 Safari/537.36', 5, 'android', 'tablet'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', 5, 'ios', 'mobile'],
    [MAC, 5, 'ios', 'tablet'],
    [MAC, 0, 'macos', 'desktop'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120', 10, 'windows', 'desktop'],
    ['Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) Chrome/120', 0, 'linux', 'desktop'],
    ['', 0, 'other', 'desktop'],
  ];
  for (const [ua, touch, os, device] of cases) {
    assert.equal(resolveOsFamily(ua, touch), os, ua);
    assert.equal(resolveDeviceCategory(ua, touch), device, ua);
  }
});

test('isIosWeb：没有 document 的环境（原生 App）恒为 false', () => {
  assert.equal(isIosWeb(), false);
});

test('resolveInternalTester：URL 优先于已保存标记', () => {
  assert.equal(resolveInternalTester('?internal=1', null), true);
  assert.equal(resolveInternalTester('?a=b&internal=0', '1'), false);
  assert.equal(resolveInternalTester('', '1'), true);
  assert.equal(resolveInternalTester('?internal=10', null), false);
});

test('looksAutomated：只认明确的自动化信号', () => {
  assert.equal(looksAutomated({ languageCount: 2, outerWidth: 390, outerHeight: 844 }), false);
  assert.equal(looksAutomated({}), false);
  assert.equal(looksAutomated({ languageCount: 0 }), true);
  assert.equal(looksAutomated({ outerWidth: 0, outerHeight: 0 }), true);
  assert.equal(looksAutomated({ event: { type: 'click', isTrusted: false } }), true);
  assert.equal(looksAutomated({ event: { type: 'popstate', isTrusted: false } }), false);
});

test('pageSlugFromPath：首页为 home，去掉 /es 前缀', () => {
  assert.equal(pageSlugFromPath('/'), 'home');
  assert.equal(pageSlugFromPath('/es/'), 'home');
  assert.equal(pageSlugFromPath('/es/offset/'), 'offset');
  assert.equal(pageSlugFromPath('/estimate/'), 'estimate');
});
