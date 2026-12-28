/**
 * 静态文章页（scripts/gen-seo-pages.py）与 SPA 是两套代码，这里跑一遍真实生成结果，
 * 断言内嵌计算器的公式、预填结果和埋点属性与 TS 实现一致。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';

import { calculateStubUpMark } from '../calculators/geometry/geometry.ts';
import { defaultBenderSpec } from '../calculators/geometry/benderSpecs.ts';
import { calculateOffset } from '../calculators/offset/offset.ts';
import { calculateThreePointSaddle } from '../calculators/saddle/saddle.ts';
import { OFFSET_ANGLES, TAKE_UP_OPTIONS } from '../constants.ts';
import { resolveDeviceCategory, resolveOsFamily } from '../lib/webClient.ts';

const MINI_CALC_SLUGS = [
  'offset-multiplier-guide',
  '6-inch-offset-3-4-emt-30-degrees',
  '1-2-emt-90-stub-up-take-up-fix',
  '3-point-saddle-3-inch-pipe-marks',
  'es/offset-6-pulgadas-emt-3-4-30-grados',
  'es/doblez-90-emt-1-2-ajuste-deduccion',
  'es/silla-3-puntos-tubo-3-pulgadas-marcas',
];

const root = join(import.meta.dirname, '../..');
const outDir = mkdtempSync(join(tmpdir(), 'seo-pages-'));
execFileSync('python3', [join(root, 'scripts/gen-seo-pages.py'), outDir, 'https://bendcalc.wattflow.net']);
const pages = new Map(
  MINI_CALC_SLUGS.map((slug) => [slug, readFileSync(join(outDir, slug, 'index.html'), 'utf8')]),
);
const PRACTICE_LINK_SLUGS = ['conduit-bending-formula', 'conduit-bending-chart', 'offset-multiplier-guide'];
const practicePages = new Map(
  [...PRACTICE_LINK_SLUGS, '6-inch-offset-3-4-emt-30-degrees', 'es/offset-6-pulgadas-emt-3-4-30-grados']
    .map((slug) => [slug, readFileSync(join(outDir, slug, 'index.html'), 'utf8')]),
);
rmSync(outDir, { recursive: true });

test('免费电工理论链接仅出现在三篇相关英文学习文章，并保留来源归因', () => {
  for (const [slug, html] of practicePages) {
    const matches = [...html.matchAll(/href="(https:\/\/electrician\.wattflow\.net[^"]+)"/g)];
    if (!PRACTICE_LINK_SLUGS.includes(slug)) {
      assert.equal(matches.length, 0, slug);
      continue;
    }
    assert.equal(matches.length, 1, slug);
    const url = new URL(matches[0][1].replaceAll('&amp;', '&'));
    assert.equal(url.pathname, '/us/electrical-theory-questions/');
    assert.equal(url.searchParams.get('utm_source'), 'bendcalc');
    assert.equal(url.searchParams.get('utm_medium'), 'referral');
    assert.equal(url.searchParams.get('utm_campaign'), 'electrician_practice');
    assert.equal(url.searchParams.get('utm_content'), slug);
    assert.ok(html.includes('not official licensing exam questions'));
    assert.ok(html.includes('seo_landing_cta_clicked'));
    assert.ok(html.includes('google_play_cta_clicked'));
  }
});

type Numbers = Record<string, number>;
const sandbox = {
  module: { exports: {} as Record<string, unknown> },
};
vm.runInNewContext(readFileSync(join(root, 'scripts/seo-mini-calc.js'), 'utf8'), sandbox);
const { parseInches, formatInches, compute } = sandbox.module.exports as {
  parseInches: (text: string) => number | null;
  formatInches: (inches: number) => string;
  compute: (kind: string, input: Record<string, unknown>) => Numbers | null;
};

test('内嵌计算器公式与 TS 计算器一致', () => {
  for (const height of [0.5, 3, 4.625, 6, 14.375, 30]) {
    for (const angle of OFFSET_ANGLES) {
      const expected = calculateOffset(height, angle);
      const actual = compute('offset', { height, angle });
      assert.equal(actual?.spacing, expected?.distanceBetweenBends);
      assert.equal(actual?.shrink, expected?.shrink);
    }
    for (const angle of [45, 60] as const) {
      const expected = calculateThreePointSaddle(height, angle);
      const actual = compute('saddle3', { height, angle });
      assert.equal(actual?.spacing, expected?.markSpacingInches);
      assert.equal(actual?.shrink, expected?.shrinkInches);
    }
    for (const { size, takeUpInches } of TAKE_UP_OPTIONS) {
      const expected = calculateStubUpMark(height, { ...defaultBenderSpec(), takeUp: takeUpInches });
      assert.equal(compute('stub', { height, size })?.mark ?? null, expected);
    }
  }
});

test('内嵌计算器：输入解析、读数格式与无效场景', () => {
  assert.equal(parseInches('14-3/8'), 14.375);
  assert.equal(parseInches(' 14 3/8" '), 14.375);
  assert.equal(parseInches('3/8'), 0.375);
  assert.equal(parseInches('6.5'), 6.5);
  for (const bad of ['', 'abc', '-3', '0', '1/0', '6..5']) assert.equal(parseInches(bad), null, bad);
  assert.equal(formatInches(37.5), '37-1/2"');
  assert.equal(formatInches(0.5625), '9/16"');
  assert.equal(formatInches(12), '12"');
  assert.equal(compute('stub', { height: 4, size: '1/2' }), null);
  // 固定端太近放不下标记：间距和收缩仍然有效，只是不给标记位置。
  assert.deepEqual({ ...compute('offset', { height: 6, angle: 30, distance: 5 }) }, { spacing: 12, shrink: 1.5 });
  assert.equal(compute('saddle3', { height: 3, angle: 45, distance: 2 })?.mark1, undefined);
});

for (const [slug, html] of pages) {
  test(`${slug}：预填结果写在初始 HTML 里且计算正确`, () => {
    const section = /<section class="mini-calc"[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';
    const kind = /data-kind="(\w+)"/.exec(section)?.[1] ?? '';
    const text = (name: string) =>
      new RegExp(`type="text" name="${name}" value="([^"]*)"`).exec(section)?.[1] ?? '';
    const checked = (name: string) =>
      new RegExp(`name="${name}" value="([^"]*)" checked`).exec(section)?.[1];
    const result = compute(kind, {
      height: parseInches(text('height')),
      distance: parseInches(text('distance')) ?? 0,
      angle: checked('angle'),
      size: checked('size'),
    });
    const cells = [...section.matchAll(/data-out="(\w+)">([^<]*)</g)];
    assert.ok(result && cells.length >= 2);
    for (const [, key, value] of cells) {
      assert.equal(value.replace('&quot;', '"'), formatInches(result[key]), key);
    }
    // 安装卡默认隐藏，正文与 FAQ 仍在计算器之后的初始 HTML 里。
    assert.match(section, /class="mini-calc-app play-cta" hidden/);
    assert.ok(html.indexOf('<table>', html.indexOf(section)) > 0);
  });
}

interface FakeVisit {
  ua: string;
  touch?: number;
  search?: string;
  webdriver?: boolean;
  session?: Map<string, string>;
  local?: Map<string, string>;
}

function visit(slug: string, opts: FakeVisit) {
  const store = (map: Map<string, string>) => ({
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  });
  const sent: Array<{ event_type: string; event_properties: Record<string, unknown>; user_properties: unknown }> = [];
  const window: Record<string, unknown> = {
    location: { hostname: 'bendcalc.wattflow.net', pathname: `/${slug}/`, search: opts.search ?? '' },
    sessionStorage: store(opts.session ?? new Map()),
    localStorage: store(opts.local ?? new Map()),
    outerWidth: 390,
    outerHeight: 844,
  };
  const snippet = [...(pages.get(slug) ?? '').matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((match) => match[1])
    .find((code) => code.includes('__ampTrack=send'));
  assert.ok(snippet);
  vm.runInNewContext(snippet, {
    window,
    URLSearchParams,
    document: { referrer: '', documentElement: { lang: slug.startsWith('es/') ? 'es' : 'en' } },
    navigator: {
      userAgent: opts.ua,
      maxTouchPoints: opts.touch ?? 0,
      languages: ['en-US'],
      webdriver: opts.webdriver ?? false,
      sendBeacon: (_url: string, body: string) => sent.push(JSON.parse(body).events[0]),
    },
  });
  return { sent, track: window.__ampTrack as (ev: string, src: string, extra?: object) => void };
}

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile Safari/537.36';
const GUIDE = '6-inch-offset-3-4-emt-30-degrees';

test('静态页访客属性与 src/lib/webClient.ts 一致', () => {
  const cases: Array<[string, number]> = [
    [ANDROID, 5],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', 5],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', 5],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', 0],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120', 0],
    ['Mozilla/5.0 (X11; Linux x86_64) Firefox/120', 0],
  ];
  for (const [ua, touch] of cases) {
    const [event] = visit(GUIDE, { ua, touch }).sent;
    assert.equal(event.event_type, 'seo_landing_viewed');
    assert.equal(event.event_properties.os_family, resolveOsFamily(ua, touch), ua);
    assert.equal(event.event_properties.device_category, resolveDeviceCategory(ua, touch), ua);
    assert.equal(event.event_properties.referrer_domain, 'direct');
    assert.deepEqual({ ...(event.user_properties as object) }, { is_internal_tester: false, is_automation: false });
  }
  assert.equal(visit('es/doblez-90-emt-1-2-ajuste-deduccion', { ua: ANDROID }).sent[0].event_properties.app_lang, 'es');
});

test('静态页：首触 UTM 不被覆盖，Play 点击另带 play_utm_*', () => {
  const session = new Map<string, string>();
  visit(GUIDE, { ua: ANDROID, session, search: '?utm_source=youtube&utm_medium=shorts' });
  const { sent, track } = visit(GUIDE, { ua: ANDROID, session, search: '?utm_source=reddit' });
  assert.equal(sent[0].event_properties.utm_source, 'youtube');
  track('google_play_cta_clicked', 'post_calc_result');
  const click = sent[1].event_properties;
  assert.equal(click.utm_source, 'youtube');
  assert.equal(click.cta_placement, 'post_calc_result');
  assert.equal(click.play_utm_source, 'web_seo');
  assert.equal(click.play_utm_campaign, GUIDE);
});

test('静态页：internal=1 跨页保留，internal=0 清除；爬虫与自动化不上报', () => {
  const local = new Map<string, string>();
  const flag = (search: string) =>
    visit(GUIDE, { ua: ANDROID, local, search }).sent[0].event_properties.is_internal_tester;
  assert.equal(flag(''), false);
  assert.equal(flag('?internal=1'), true);
  assert.equal(flag(''), true);
  assert.equal(flag('?internal=0'), false);
  assert.equal(flag(''), false);
  assert.equal(visit(GUIDE, { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }).sent.length, 0);
  assert.equal(visit(GUIDE, { ua: ANDROID, webdriver: true }).sent.length, 0);
});
