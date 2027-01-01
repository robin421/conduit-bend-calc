import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  AMPLITUDE_ACTIVATED_KEY,
  AMPLITUDE_API_ENDPOINT,
  AMPLITUDE_DEVICE_ID_KEY,
  AMPLITUDE_OFFLINE_QUEUE_CAP,
  AMPLITUDE_OFFLINE_QUEUE_KEY,
  AMPLITUDE_SESSION_TIMEOUT_MS,
  AMPLITUDE_UTM_STORAGE_KEY,
  buildAmplitudeHttpBody,
  createAmplitudeClient,
  DEFAULT_AMPLITUDE_API_KEY,
  isExcludedAnalyticsEnvironment,
  isBillingTelemetryEvent,
  parseIncomingUtmParams,
  parseOfflineQueue,
  parseSessionState,
  resolveAmplitudeApiKey,
  resolveAmplitudeEnvironment,
  resolveBillingEnvironment,
  sanitizeEventProperties,
  sanitizeEventType,
  sanitizeIncomingUtmParams,
  sanitizeUserProperties,
  WEB_AMPLITUDE_API_KEY,
} from './amplitudeCore.ts';
import type { HistoryStorage } from './historyStore.ts';

function createMemoryStorage(initial: Record<string, string> = {}): HistoryStorage & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    async getItem(key: string): Promise<string | null> {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    async setItem(key: string, value: string): Promise<void> {
      data[key] = value;
    },
    async removeItem(key: string): Promise<void> {
      delete data[key];
    },
  };
}

test('sanitizeEventProperties：严格白名单过滤 PII 与用户输入值，并截断超长字符串', () => {
  const longTool = 'x'.repeat(150);
  const cleaned = sanitizeEventProperties({
    tool_name: longTool,
    unit_system: 'imperial',
    platform: 'android',
    email: 'user@example.com',
    phone: '1234567890',
    receipt: 'purchase-token-secret',
    user_input_rise: 12.5,
    history_items: '["offset"]',
    bad_number: Number.NaN,
    empty_str: '   ',
  });

  assert.ok(cleaned);
  assert.equal((cleaned.tool_name as string).length, 100);
  assert.equal(cleaned.unit_system, 'imperial');
  assert.equal(cleaned.platform, 'android');
  assert.equal('email' in cleaned, false);
  assert.equal('phone' in cleaned, false);
  assert.equal('receipt' in cleaned, false);
  assert.equal('user_input_rise' in cleaned, false);
  assert.equal('history_items' in cleaned, false);
  assert.equal('bad_number' in cleaned, false);
  assert.equal('empty_str' in cleaned, false);
});

test('buildAmplitudeHttpBody：构造符合 Amplitude HTTP API v2 规范的 payload', () => {
  const body = buildAmplitudeHttpBody({
    apiKey: DEFAULT_AMPLITUDE_API_KEY,
    deviceId: 'anon-device-1234',
    sessionId: 1700000000000,
    eventType: 'calculation_completed',
    time: 1700000001234,
    platform: 'android',
    appVersion: '1.10.1',
    language: 'en-US',
    eventProperties: {
      bend_type: 'offset',
      tool_name: 'offset',
      unit_system: 'imperial',
      secret_token: 'should-drop',
    },
  });

  assert.equal(body.api_key, DEFAULT_AMPLITUDE_API_KEY);
  assert.equal(body.events.length, 1);
  assert.deepEqual(body.events[0], {
    device_id: 'anon-device-1234',
    session_id: 1700000000000,
    event_type: 'calculation_completed',
    time: 1700000001234,
    platform: 'android',
    app_version: '1.10.1',
    language: 'en-US',
    ip: '$remote',
    event_properties: {
      bend_type: 'offset',
      tool_name: 'offset',
      unit_system: 'imperial',
    },
  });
});

test('sanitizeEventType：清洗非法字符并限制长度', () => {
  assert.equal(sanitizeEventType('  pro paywall/viewed! '), 'pro_paywall_viewed_');
  assert.equal(sanitizeEventType(''), 'unknown_event');
  assert.equal(sanitizeEventType('a'.repeat(100)).length, 64);
});

test('parseSessionState：30 分钟内沿用 sessionId，超时自动刷新', () => {
  const t0 = 1_700_000_000_000;
  const raw = JSON.stringify({ sessionId: t0, lastActiveAt: t0 });

  const within = parseSessionState(raw, t0 + AMPLITUDE_SESSION_TIMEOUT_MS - 1000);
  assert.equal(within.sessionId, t0);
  assert.equal(within.lastActiveAt, t0 + AMPLITUDE_SESSION_TIMEOUT_MS - 1000);

  const expired = parseSessionState(raw, t0 + AMPLITUDE_SESSION_TIMEOUT_MS + 1);
  assert.equal(expired.sessionId, t0 + AMPLITUDE_SESSION_TIMEOUT_MS + 1);
  assert.equal(expired.lastActiveAt, t0 + AMPLITUDE_SESSION_TIMEOUT_MS + 1);
});

test('createAmplitudeClient：持久化匿名 device_id、刷新 session 并正确上报 HTTP 请求', async () => {
  let clock = 1_700_000_000_000;
  const storage = createMemoryStorage();
  const requests: Array<{ url: string; body: any }> = [];

  const client = createAmplitudeClient({
    storage,
    now: () => clock,
    platform: 'web',
    appVersion: '1.10.1',
    language: 'en-US',
    uuid: () => 'anon-uuid-0001',
    fetchFn: (async (url: string, init?: RequestInit) => {
      requests.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
      return new Response(JSON.stringify({ code: 200 }), { status: 200 });
    }) as typeof fetch,
  });

  await client.init();
  assert.equal(storage.data[AMPLITUDE_DEVICE_ID_KEY], 'anon-uuid-0001');

  const ok1 = await client.logScreenView('CalcHome');
  assert.equal(ok1, true);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, AMPLITUDE_API_ENDPOINT);
  assert.equal(requests[0].body.events[0].event_type, 'screen_view');
  assert.deepEqual(requests[0].body.events[0].event_properties, { screen_name: 'CalcHome' });
  const firstSessionId = requests[0].body.events[0].session_id;

  // 推进 31 分钟，触发 session_id 刷新
  clock += AMPLITUDE_SESSION_TIMEOUT_MS + 60_000;
  await client.logEvent('feedback_opened', { source: 'feedback_card' });
  assert.equal(requests.length, 2);
  assert.equal(requests[1].body.events[0].session_id, clock);
  assert.notEqual(requests[1].body.events[0].session_id, firstSessionId);
});

test('markActivationIfNeeded：首次成功计算仅触发一次 activation_completed', async () => {
  const storage = createMemoryStorage();
  const sentEvents: string[] = [];

  const client = createAmplitudeClient({
    storage,
    uuid: () => 'anon-uuid-0002',
    fetchFn: (async (_url: string, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      sentEvents.push(parsed.events[0].event_type);
      return new Response('{}', { status: 200 });
    }) as typeof fetch,
  });

  const first = await client.markActivationIfNeeded({ tool_name: 'offset', unit_system: 'imperial', platform: 'android' });
  const second = await client.markActivationIfNeeded({ tool_name: 'stub', unit_system: 'imperial', platform: 'android' });

  assert.equal(first, true);
  assert.equal(second, false);
  assert.deepEqual(sentEvents, ['activation_completed']);
  assert.equal(storage.data[AMPLITUDE_ACTIVATED_KEY], '1');
});

test('createAmplitudeClient：网络失败或存储异常时静默容错，不抛未捕获异常', async () => {
  const brokenStorage: HistoryStorage = {
    async getItem() {
      throw new Error('storage read failed');
    },
    async setItem() {
      throw new Error('storage write failed');
    },
    async removeItem() {
      throw new Error('storage remove failed');
    },
  };

  const client = createAmplitudeClient({
    storage: brokenStorage,
    uuid: () => 'anon-uuid-fallback',
    fetchFn: (async () => {
      throw new Error('offline');
    }) as typeof fetch,
  });

  await client.init();
  const ok = await client.logEvent('calculation_completed', { tool_name: 'offset' });
  assert.equal(ok, false);
});

test('resolveAmplitudeApiKey：Web 端与 Native 端项目隔离，支持 envKey 覆盖', () => {
  assert.equal(resolveAmplitudeApiKey('web'), WEB_AMPLITUDE_API_KEY);
  assert.equal(resolveAmplitudeApiKey('android'), DEFAULT_AMPLITUDE_API_KEY);
  assert.equal(resolveAmplitudeApiKey('ios'), DEFAULT_AMPLITUDE_API_KEY);
  assert.equal(resolveAmplitudeApiKey('web', '   '), WEB_AMPLITUDE_API_KEY);
  assert.equal(resolveAmplitudeApiKey('android', ''), DEFAULT_AMPLITUDE_API_KEY);
  assert.equal(resolveAmplitudeApiKey('web', 'custom-override-key'), 'custom-override-key');
  assert.equal(resolveAmplitudeApiKey('android', ' custom-native-key '), 'custom-native-key');
});

test('sanitizeEventProperties：保留 Web 漏斗新增白名单属性并过滤非白名单尺寸', () => {
  const cleaned = sanitizeEventProperties({
    calculator: 'offset',
    mode: 'stub',
    unit: 'imperial',
    lang: 'es',
    target: '4-point-saddle',
    source: 'calculator_drawer',
    page_slug: 'emt-conduit-bending-chart',
    rise_inches: 6,
    stub_height: 12,
  });

  assert.deepEqual(cleaned, {
    calculator: 'offset',
    mode: 'stub',
    unit: 'imperial',
    lang: 'es',
    target: '4-point-saddle',
    source: 'calculator_drawer',
    page_slug: 'emt-conduit-bending-chart',
  });
});

test('sanitizeEventProperties：保留 Phase 1 付费墙与单位模式新增白名单字段', () => {
  const cleaned = sanitizeEventProperties({
    sku_status: 'available',
    price_loaded: true,
    unit_mode: 'fractional',
    dismiss_method: 'back',
    product_id: 'conduit_bend_calc_pro_lifetime',
    purchase_token: 'secret-token',
    measured_stub: 17.375,
  });

  assert.deepEqual(cleaned, {
    sku_status: 'available',
    price_loaded: true,
    unit_mode: 'fractional',
    dismiss_method: 'back',
    product_id: 'conduit_bend_calc_pro_lifetime',
  });
});

test('sanitizeEventProperties：放行 Value-First 漏斗离散/布尔维度并严格过滤实测数值与档案名', () => {
  const cleaned = sanitizeEventProperties({
    source: 'offset_calibration',
    mode: 'quick',
    scene: 'calibration',
    action: 'delta_chip',
    delta_bucket: 'large',
    has_personal_data: true,
    has_hidden_history: true,
    base_take_up: 5,
    measured_take_up: 5.375,
    delta_inches: 0.375,
    conduit_size: '1/2 EMT',
    profile_name: 'My Shop Klein',
  });

  assert.deepEqual(cleaned, {
    source: 'offset_calibration',
    mode: 'quick',
    scene: 'calibration',
    action: 'delta_chip',
    delta_bucket: 'large',
    has_personal_data: true,
    has_hidden_history: true,
    // 页面上选中的标准管径（枚举值），不是用户实测的尺寸。
    conduit_size: '1/2 EMT',
  });
});

test('sanitizeUserProperties：仅允许 is_pro / unit_system / app_lang，过滤 PII 与尺寸', () => {
  const cleaned = sanitizeUserProperties({
    is_pro: true,
    unit_system: 'decimal',
    app_lang: 'en',
    email: 'user@example.com',
    receipt: 'tok_123',
    stub_height: 12,
    extra: 'drop',
  });

  assert.deepEqual(cleaned, {
    is_pro: true,
    unit_system: 'decimal',
    app_lang: 'en',
  });
  assert.equal(sanitizeUserProperties({ email: 'user@example.com' }), undefined);
});

test('buildAmplitudeHttpBody 与 createAmplitudeClient：缓存并附带白名单 user_properties', async () => {
  const body = buildAmplitudeHttpBody({
    apiKey: DEFAULT_AMPLITUDE_API_KEY,
    deviceId: 'anon-device-user-props',
    sessionId: 1700000000000,
    eventType: 'pro_paywall_viewed',
    time: 1700000001000,
    platform: 'android',
    appVersion: '1.10.1',
    language: 'en-US',
    eventProperties: { trigger_source: 'calibration', sku_status: 'available', price_loaded: true },
    userProperties: { is_pro: false, unit_system: 'fractional', app_lang: 'en', receipt: 'drop-me' },
  });

  assert.deepEqual(body.events[0].user_properties, {
    is_pro: false,
    unit_system: 'fractional',
    app_lang: 'en',
  });

  const storage = createMemoryStorage();
  const payloads: Array<any> = [];
  const client = createAmplitudeClient({
    storage,
    uuid: () => 'anon-uuid-user-props',
    fetchFn: (async (_url: string, init?: RequestInit) => {
      payloads.push(JSON.parse(String(init?.body ?? '{}')));
      return new Response('{}', { status: 200 });
    }) as typeof fetch,
  });

  // 未设置 user_properties 时不附带该字段
  await client.logEvent('pro_paywall_viewed', { trigger_source: 'direct' });
  assert.equal('user_properties' in payloads[0].events[0], false);

  // 分次设置并合并缓存，非法字段被清洗
  client.setUserProperties({ is_pro: false, unit_system: 'fractional', email: 'drop@example.com' });
  client.setUserProperties({ app_lang: 'es' });
  await client.logEvent('calculation_completed', { tool_name: 'offset', unit_mode: 'fractional' });
  assert.deepEqual(payloads[1].events[0].user_properties, {
    is_pro: false,
    unit_system: 'fractional',
    app_lang: 'es',
  });

  // 后续更新覆盖对应键
  client.setUserProperties({ is_pro: true });
  await client.logEvent('pro_entitlement_granted', { outcome: 'purchased', product_id: 'conduit_bend_calc_pro_lifetime' });
  assert.deepEqual(payloads[2].events[0].user_properties, {
    is_pro: true,
    unit_system: 'fractional',
    app_lang: 'es',
  });
});

test('isExcludedAnalyticsEnvironment：屏蔽 dev / localhost / pages.dev / webdriver / bots，forceSend 可覆盖', () => {
  assert.equal(isExcludedAnalyticsEnvironment(), false);
  assert.equal(isExcludedAnalyticsEnvironment({ hostname: 'bendcalc.wattflow.net', userAgent: 'Mozilla/5.0' }), false);

  // 开发模式
  assert.equal(isExcludedAnalyticsEnvironment({ isDev: true }), true);

  // 本地与预览域名
  assert.equal(isExcludedAnalyticsEnvironment({ hostname: 'localhost' }), true);
  assert.equal(isExcludedAnalyticsEnvironment({ hostname: '127.0.0.1' }), true);
  assert.equal(isExcludedAnalyticsEnvironment({ hostname: '0.0.0.0' }), true);
  assert.equal(isExcludedAnalyticsEnvironment({ hostname: 'macbook.local' }), true);
  assert.equal(isExcludedAnalyticsEnvironment({ hostname: 'abc123.conduit-bend-calc.pages.dev' }), true);
  assert.equal(isExcludedAnalyticsEnvironment({ hostname: 'LOCALHOST' }), true);

  // 自动化与爬虫
  assert.equal(isExcludedAnalyticsEnvironment({ webdriver: true }), true);
  assert.equal(isExcludedAnalyticsEnvironment({ userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }), true);
  assert.equal(isExcludedAnalyticsEnvironment({ userAgent: 'Mozilla/5.0 (compatible; Bingbot/2.0)' }), true);
  assert.equal(isExcludedAnalyticsEnvironment({ userAgent: 'HeadlessChrome/120.0' }), true);
  assert.equal(isExcludedAnalyticsEnvironment({ userAgent: 'Playwright/1.45' }), true);
  assert.equal(isExcludedAnalyticsEnvironment({ userAgent: 'Puppeteer/22.0' }), true);

  assert.equal(isExcludedAnalyticsEnvironment({ userAgent: 'Mozilla/5.0 (compatible; AhrefsBot/7.0)' }), true);
  assert.equal(isExcludedAnalyticsEnvironment({ userAgent: 'Mozilla/5.0 (compatible; Google-InspectionTool/1.0)' }), true);
  // CUBOT 是真实手机品牌，不能当成爬虫
  assert.equal(
    isExcludedAnalyticsEnvironment({ userAgent: 'Mozilla/5.0 (Linux; Android 13; CUBOT P80) Chrome/120.0 Mobile' }),
    false,
  );

  // forceSend 强制放行
  assert.equal(
    isExcludedAnalyticsEnvironment({
      isDev: true,
      hostname: 'localhost',
      webdriver: true,
      userAgent: 'HeadlessChrome/120.0',
      forceSend: true,
    }),
    false,
  );
});

test('createAmplitudeClient：命中 isExcluded 时阻止所有真实上报且不写入激活标记', async () => {
  const storage = createMemoryStorage();
  let fetchCalls = 0;
  const client = createAmplitudeClient({
    storage,
    isExcluded: () => true,
    fetchFn: (async () => {
      fetchCalls += 1;
      return new Response('{}', { status: 200 });
    }) as typeof fetch,
  });

  assert.equal(await client.logEvent('calculation_completed', { calculator: 'offset' }), false);
  assert.equal(await client.logScreenView('SeoOffset'), false);
  assert.equal(await client.markActivationIfNeeded({ calculator: 'offset' }), false);
  assert.equal(fetchCalls, 0);
  assert.equal(storage.data[AMPLITUDE_ACTIVATED_KEY], undefined);
});

test('sanitizeEventProperties：放行 UTM 与 cta_placement 归因白名单字段', () => {
  const cleaned = sanitizeEventProperties({
    utm_source: 'web_seo',
    utm_medium: 'tool_cta',
    utm_campaign: '3-point-saddle',
    cta_placement: 'below_result',
    email: 'drop@example.com',
  });

  assert.deepEqual(cleaned, {
    utm_source: 'web_seo',
    utm_medium: 'tool_cta',
    utm_campaign: '3-point-saddle',
    cta_placement: 'below_result',
  });
});

test('parseIncomingUtmParams：解析标准 UTM、转小写、剔除非白名单字符并截断 40 字符', () => {
  assert.equal(AMPLITUDE_UTM_STORAGE_KEY, '@conduit_amplitude_utm');

  assert.deepEqual(
    parseIncomingUtmParams(
      '?utm_source=youtube_shorts&utm_medium=short_video&utm_campaign=t32_offset_6in_30deg',
    ),
    {
      utm_source: 'youtube_shorts',
      utm_medium: 'short_video',
      utm_campaign: 't32_offset_6in_30deg',
    },
  );

  // 无前导问号、大小写混合、特殊字符清洗、40 字符截断、忽略非白名单与 PII 参数
  const longCampaign = 'T32_Campaign-' + 'A'.repeat(60);
  const parsed = parseIncomingUtmParams(
    `utm_source=YouTube%20Shorts!&utm_medium=Short/Video$2026&utm_campaign=${longCampaign}&utm_term=ignore&utm_content=ignore&email=user@example.com&gclid=12345#section`,
  );
  assert.deepEqual(parsed, {
    utm_source: 'youtubeshorts',
    utm_medium: 'shortvideo2026',
    utm_campaign: ('t32_campaign-' + 'a'.repeat(60)).slice(0, 40),
  });
  assert.equal(parsed.utm_campaign?.length, 40);
});

test('parseIncomingUtmParams：忽略空值、纯非法字符与畸形查询串且不抛异常', () => {
  assert.deepEqual(parseIncomingUtmParams(''), {});
  assert.deepEqual(parseIncomingUtmParams('?'), {});
  assert.deepEqual(parseIncomingUtmParams('???===&&&'), {});
  assert.deepEqual(parseIncomingUtmParams('?utm_source=&utm_medium=   &utm_campaign=!!!@@@'), {});
  assert.deepEqual(parseIncomingUtmParams('?email=test@example.com&foo=bar'), {});
  // 畸形百分号编码应静默清洗而非抛出 URIError
  assert.deepEqual(
    parseIncomingUtmParams('?utm_source=%E0%A4%FFreddit&utm_medium=community_post'),
    {
      utm_source: 'reddit',
      utm_medium: 'community_post',
    },
  );
  assert.deepEqual(
    parseIncomingUtmParams('?utm_source=%E0%A4%80&utm_medium=short_video'),
    {
      utm_medium: 'short_video',
    },
  );
});

test('sanitizeIncomingUtmParams：清洗 sessionStorage 读回对象并剔除非白名单键', () => {
  assert.deepEqual(
    sanitizeIncomingUtmParams({
      utm_source: 'FIELD_GUIDE!!',
      utm_medium: 'organic_article',
      utm_campaign: 't32_saddle3_3in_pipe',
      email: 'leak@example.com',
      extra: 123,
    }),
    {
      utm_source: 'field_guide',
      utm_medium: 'organic_article',
      utm_campaign: 't32_saddle3_3in_pipe',
    },
  );
  assert.deepEqual(sanitizeIncomingUtmParams(null), {});
  assert.deepEqual(sanitizeIncomingUtmParams('bad-string'), {});
});

test('createAmplitudeClient：defaultEventProperties 自动合并会话 UTM，显式事件属性优先覆盖', async () => {
  const storage = createMemoryStorage();
  const payloads: Array<any> = [];

  const client = createAmplitudeClient({
    storage,
    platform: 'web',
    uuid: () => 'anon-uuid-utm',
    defaultEventProperties: () => ({
      utm_source: 'youtube_shorts',
      utm_medium: 'short_video',
      utm_campaign: 't32_offset_6in_30deg',
      email: 'should-be-stripped@example.com',
    }),
    fetchFn: (async (_url: string, init?: RequestInit) => {
      payloads.push(JSON.parse(String(init?.body ?? '{}')));
      return new Response('{}', { status: 200 });
    }) as typeof fetch,
  });

  // 1) screen_view 自动携带入站 UTM，且过滤非白名单字段
  await client.logScreenView('SeoOffset');
  assert.deepEqual(payloads[0].events[0].event_properties, {
    screen_name: 'SeoOffset',
    utm_source: 'youtube_shorts',
    utm_medium: 'short_video',
    utm_campaign: 't32_offset_6in_30deg',
  });

  // 2) calculation_completed 自动携带入站 UTM，undefined 不会覆盖默认值
  await client.logEvent('calculation_completed', {
    calculator: 'offset',
    utm_source: undefined,
  });
  assert.deepEqual(payloads[1].events[0].event_properties, {
    calculator: 'offset',
    utm_source: 'youtube_shorts',
    utm_medium: 'short_video',
    utm_campaign: 't32_offset_6in_30deg',
  });

  // 3) activation_completed 自动携带入站 UTM
  await client.markActivationIfNeeded({ tool_name: 'offset', platform: 'web' });
  assert.deepEqual(payloads[2].events[0].event_properties, {
    tool_name: 'offset',
    platform: 'web',
    utm_source: 'youtube_shorts',
    utm_medium: 'short_video',
    utm_campaign: 't32_offset_6in_30deg',
  });

  // 4) google_play_cta_clicked 的显式出站 UTM 属性优先覆盖会话入站 UTM
  await client.logEvent('google_play_cta_clicked', {
    source: 'seo_tool_cta',
    page_slug: 'offset',
    utm_source: 'web_seo',
    utm_medium: 'tool_cta',
    utm_campaign: 'offset',
    cta_placement: 'below_result',
  });
  assert.deepEqual(payloads[3].events[0].event_properties, {
    source: 'seo_tool_cta',
    page_slug: 'offset',
    utm_source: 'web_seo',
    utm_medium: 'tool_cta',
    utm_campaign: 'offset',
    cta_placement: 'below_result',
  });
});

test('createAmplitudeClient：defaultEventProperties 抛异常时静默降级', async () => {
  const storage = createMemoryStorage();
  const payloads: Array<any> = [];

  const client = createAmplitudeClient({
    storage,
    uuid: () => 'anon-uuid-utm-err',
    defaultEventProperties: () => {
      throw new Error('sessionStorage blocked');
    },
    fetchFn: (async (_url: string, init?: RequestInit) => {
      payloads.push(JSON.parse(String(init?.body ?? '{}')));
      return new Response('{}', { status: 200 });
    }) as typeof fetch,
  });

  const ok = await client.logEvent('calculation_completed', { calculator: 'stub-up' });
  assert.equal(ok, true);
  assert.deepEqual(payloads[0].events[0].event_properties, { calculator: 'stub-up' });
});

test('buildAmplitudeHttpBody：v2.1 新增工作台交互事件属性全部命中白名单且零 PII', () => {
  const cases = [
    {
      eventType: 'bend_tab_switched',
      props: { from: 'offset', to: 'rolling_offset', source: 'top_strip', action: 'pos_4', secret: 'drop' },
      expected: { from: 'offset', to: 'rolling_offset', source: 'top_strip', action: 'pos_4' },
    },
    {
      eventType: 'bend_tab_order_changed',
      props: { action: 'prompt_accepted', source: 'strip_banner', tool_name: 'rolling_offset' },
      expected: { action: 'prompt_accepted', source: 'strip_banner', tool_name: 'rolling_offset' },
    },
    {
      eventType: 'bender_changed',
      props: { source: 'workbench_sheet', mode: 'EMT', action: 'calibrated' },
      expected: { source: 'workbench_sheet', mode: 'EMT', action: 'calibrated' },
    },
    {
      eventType: 'fraction_keypad_used',
      props: { tool_name: 'three_point_saddle', unit_mode: 'fractional', action: 'with_16ths', raw_value: '4-3/16' },
      expected: { tool_name: 'three_point_saddle', unit_mode: 'fractional', action: 'with_16ths' },
    },
    {
      eventType: 'diagram_expanded',
      props: { tool_name: 'offset', bend_type: 'offset' },
      expected: { tool_name: 'offset', bend_type: 'offset' },
    },
    {
      eventType: 'feasibility_badge_tapped',
      props: { tool_name: 'offset', outcome: 'tight' },
      expected: { tool_name: 'offset', outcome: 'tight' },
    },
    {
      eventType: 'bottom_tab_switched',
      props: { from: 'Bend', to: 'Settings' },
      expected: { from: 'Bend', to: 'Settings' },
    },
  ];

  for (const item of cases) {
    const body = buildAmplitudeHttpBody({
      apiKey: DEFAULT_AMPLITUDE_API_KEY,
      deviceId: 'anon-v21',
      sessionId: 1700000000000,
      eventType: item.eventType,
      time: 1700000001000,
      platform: 'android',
      appVersion: '2.1.0',
      language: 'en-US',
      eventProperties: item.props,
    });
    assert.deepEqual(body.events[0].event_properties, item.expected);
  }
});

test('离线重试队列：发送失败持久化 @cbc_amp_offline_queue（上限 100 条），切回前台/启动后自动补传并清空', async () => {
  const storage = createMemoryStorage();
  let online = false;
  const sentBatches: Array<Array<{ event_type: string; ip: string }>> = [];

  const client = createAmplitudeClient({
    storage,
    platform: 'android',
    appVersion: '2.1.0',
    uuid: () => 'anon-offline-q',
    fetchFn: (async (_url: string, init?: RequestInit) => {
      if (!online) {
        throw new Error('offline basement');
      }
      const body = JSON.parse(String(init?.body ?? '{}'));
      sentBatches.push(body.events);
      return new Response('{}', { status: 200 });
    }) as typeof fetch,
  });

  for (let i = 0; i < AMPLITUDE_OFFLINE_QUEUE_CAP + 5; i += 1) {
    const ok = await client.logEvent('calculation_completed', {
      tool_name: 'offset',
      source: `calc_${i}`,
    });
    assert.equal(ok, false);
  }

  const queued = parseOfflineQueue(storage.data[AMPLITUDE_OFFLINE_QUEUE_KEY] ?? null);
  assert.equal(queued.length, AMPLITUDE_OFFLINE_QUEUE_CAP);
  assert.equal(queued[0].event_properties?.source, 'calc_5');
  assert.equal(queued[99].event_properties?.source, 'calc_104');
  assert.equal(queued[0].ip, '$remote');

  online = true;
  const flushed = await client.handleForeground(false);
  assert.equal(flushed, true);
  assert.equal(sentBatches.length, 1);
  assert.equal(sentBatches[0].length, AMPLITUDE_OFFLINE_QUEUE_CAP);
  assert.equal(sentBatches[0][0].ip, '$remote');
  assert.equal(storage.data[AMPLITUDE_OFFLINE_QUEUE_KEY], undefined);
});

test('handleForeground：30 分钟超时恢复时发送 app_open，未超时不重复发送', async () => {
  let clock = 1_700_000_000_000;
  const storage = createMemoryStorage();
  const sentTypes: string[] = [];

  const client = createAmplitudeClient({
    storage,
    now: () => clock,
    platform: 'android',
    appVersion: '2.1.0',
    uuid: () => 'anon-resume',
    fetchFn: (async (_url: string, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      for (const ev of parsed.events) {
        sentTypes.push(ev.event_type);
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch,
  });

  await client.init();
  await client.logEvent('app_open', { trigger_source: 'cold_start', platform: 'android' });
  assert.deepEqual(sentTypes, ['app_open']);

  clock += 5 * 60_000;
  await client.handleForeground(true, { platform: 'android' });
  assert.deepEqual(sentTypes, ['app_open']);

  clock += AMPLITUDE_SESSION_TIMEOUT_MS + 1_000;
  await client.handleForeground(true, { platform: 'android' });
  assert.deepEqual(sentTypes, ['app_open', 'app_open']);
});

test('isExcludedAsync（firebase.test.lab）：拦截发送与离线入队', async () => {
  const storage = createMemoryStorage();
  let calls = 0;
  const client = createAmplitudeClient({
    storage,
    isExcludedAsync: async () => true,
    fetchFn: (async () => {
      calls += 1;
      return new Response('{}', { status: 200 });
    }) as typeof fetch,
  });

  await client.init();
  assert.equal(await client.logEvent('app_open', { trigger_source: 'cold_start' }), false);
  assert.equal(await client.markActivationIfNeeded({ tool_name: 'offset' }), false);
  assert.equal(calls, 0);
  assert.equal(storage.data[AMPLITUDE_OFFLINE_QUEUE_KEY], undefined);
});

test('统一遥测治理：10 个通用属性口径与 prod vs test/debug/sideload/mock 隔离', async () => {
  const playRelease = resolveAmplitudeEnvironment({
    platform: 'android',
    appVersion: '2.1.1',
    buildId: '19',
    isDev: false,
    installerSource: 'google_play',
    isInternalTester: false,
    isTestLab: false,
    isAutomation: false,
  });
  assert.deepEqual(playRelease, {
    app_version: '2.1.1',
    build_id: '19',
    build_type: 'release',
    app_env: 'production',
    installer_source: 'google_play',
    is_internal_tester: false,
    is_internal_build: false,
    is_test_lab: false,
    is_automation: false,
  });
  assert.notEqual(playRelease.app_version, playRelease.build_id);
  // 客户端无服务端校验的 Google Play Release 必须为 unknown，绝不能盲标 production
  assert.equal(resolveBillingEnvironment(playRelease), 'unknown');
  assert.equal(resolveBillingEnvironment(playRelease, { serverVerifiedPurchase: true }), 'production');
  assert.equal(resolveBillingEnvironment(playRelease, { isMockBilling: true }), 'debug_mock');

  const debugEnv = resolveAmplitudeEnvironment({
    platform: 'android',
    appVersion: '2.1.1',
    buildId: '19',
    isDev: true,
    installerSource: 'sideload',
  });
  assert.equal(debugEnv.build_type, 'debug');
  assert.equal(debugEnv.app_env, 'development');
  assert.equal(debugEnv.is_internal_build, true);
  assert.equal(debugEnv.is_internal_tester, false);
  assert.equal(resolveBillingEnvironment(debugEnv), 'license_test_or_sandbox');

  const testerEnv = resolveAmplitudeEnvironment({
    platform: 'android',
    appVersion: '2.1.1',
    buildId: '19',
    isDev: false,
    installerSource: 'google_play',
    isInternalTester: true,
  });
  assert.equal(testerEnv.is_internal_tester, true);
  assert.equal(testerEnv.is_internal_build, true);
  assert.equal(testerEnv.app_env, 'internal');
  assert.equal(resolveBillingEnvironment(testerEnv), 'license_test_or_sandbox');

  const testLabEnv = resolveAmplitudeEnvironment({
    platform: 'android',
    appVersion: '2.1.1',
    buildId: '19',
    isDev: false,
    installerSource: 'google_play',
    isTestLab: true,
    isAutomation: true,
  });
  assert.equal(testLabEnv.is_test_lab, true);
  assert.equal(testLabEnv.is_automation, true);
  assert.equal(resolveBillingEnvironment(testLabEnv), 'license_test_or_sandbox');

  const webProd = resolveAmplitudeEnvironment({
    platform: 'web',
    appVersion: '2.1.1',
    buildId: 'web-19',
    isDev: false,
    hostname: 'bendcalc.wattflow.net',
    isTestLab: true, // Web 端始终强制 false
    isAutomation: false,
  });
  assert.equal(webProd.installer_source, 'web');
  assert.equal(webProd.is_test_lab, false);
  assert.equal(webProd.app_env, 'production');

  // 验证 billing_environment 只出现在付费/定价/结账/恢复/权益事件上，绝不污染普通计算事件
  assert.equal(isBillingTelemetryEvent('pro_paywall_price_status'), true);
  assert.equal(isBillingTelemetryEvent('pro_checkout_started'), true);
  assert.equal(isBillingTelemetryEvent('pro_entitlement_granted'), true);
  assert.equal(isBillingTelemetryEvent('calculation_completed'), false);
  assert.equal(isBillingTelemetryEvent('history_saved'), false);

  const storage = createMemoryStorage();
  const sent: Array<any> = [];
  const client = createAmplitudeClient({
    storage,
    platform: 'android',
    appVersion: '2.1.1',
    uuid: () => 'anon-gov-01',
    resolveEnvironment: () => ({
      common: playRelease,
      billing: resolveBillingEnvironment(playRelease),
    }),
    fetchFn: (async (_url: string, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body ?? '{}')).events[0]);
      return new Response('{}', { status: 200 });
    }) as typeof fetch,
  });

  await client.logEvent('calculation_completed', {
    tool_name: 'offset',
    billing_environment: 'production', // 即使外部误传也不应写入非计费事件
    purchaseToken: 'secret-tok',
    email: 'leak@example.com',
  });
  await client.logEvent('pro_paywall_price_status', {
    source: 'settings_screen',
    price_loaded: true,
    save_trigger: 'manual',
  });

  assert.equal(sent[0].event_properties.app_version, '2.1.1');
  assert.equal(sent[0].event_properties.build_id, '19');
  assert.equal(sent[0].event_properties.installer_source, 'google_play');
  assert.equal('billing_environment' in sent[0].event_properties, false);
  assert.equal('purchaseToken' in sent[0].event_properties, false);
  assert.equal('email' in sent[0].event_properties, false);

  assert.equal(sent[1].event_properties.billing_environment, 'unknown');
  assert.equal(sent[1].event_properties.app_version, '2.1.1');
  assert.equal(sent[1].event_properties.build_id, '19');
  assert.equal(sent[1].event_properties.save_trigger, 'manual');
});

test('付费流程新增属性命中白名单；自定义弯管器的名称和尺寸不会上传', () => {
  const priceStatus = {
    app_version: '2.1.4', build_id: '22', build_type: 'release', app_env: 'production',
    installer_source: 'google_play', is_internal_tester: false, is_internal_build: false,
    is_test_lab: false, is_automation: false, billing_environment: 'unknown',
    source: 'bender_picker', trigger_source: 'bender_picker', scene: 'calibration', entry_point: 'bender_list',
    action: 'open', sku_status: 'unknown', price_loaded: false, failure_reason: 'query_failed',
    error_code: 'E_NETWORK_ERROR', billing_response: 'NETWORK_ERROR', stage: 'query',
    attempt: 1, from_cache: true, load_ms: 300, wait_ms: 300, product_id: 'cbc_pro_lifetime',
  };
  assert.deepEqual(sanitizeEventProperties(priceStatus), priceStatus);
  assert.deepEqual(
    sanitizeEventProperties({
      source: 'workbench_sheet', entry_point: 'bender_search_empty', action: 'paywall',
      profile_name: 'My Ideal', bender_name: 'My Ideal', custom_name: 'My Ideal',
      search_query: 'my ideal', take_up: 5.5, takeUp: 5.5, radius: 4, centerlineRadius: 4,
    }),
    { source: 'workbench_sheet', entry_point: 'bender_search_empty', action: 'paywall' },
  );
});

test('buildAmplitudeHttpBody：原生端透传设备型号/OS，Web 端省略，activation_source 命中白名单', () => {
  const nativeBody = buildAmplitudeHttpBody({
    apiKey: 'test-key',
    deviceId: 'dev-android',
    sessionId: 1000,
    eventType: 'activation_completed',
    time: 2000,
    platform: 'android',
    appVersion: '2.1.4',
    language: 'en-US',
    device: {
      device_model: 'Pixel 8',
      device_brand: 'google',
      device_manufacturer: 'Google',
      os_name: 'android',
      os_version: '15',
    },
    eventProperties: { activation_source: 'calculation', tool_name: 'offset' },
  });
  const ev = nativeBody.events[0];
  assert.equal(ev.device_model, 'Pixel 8');
  assert.equal(ev.device_brand, 'google');
  assert.equal(ev.device_manufacturer, 'Google');
  assert.equal(ev.os_name, 'android');
  assert.equal(ev.os_version, '15');
  assert.equal(ev.event_properties?.activation_source, 'calculation');

  const webBody = buildAmplitudeHttpBody({
    apiKey: 'test-key',
    deviceId: 'dev-web',
    sessionId: 1000,
    eventType: 'app_open',
    time: 2000,
    platform: 'web',
    appVersion: '2.1.4',
    language: 'en-US',
  });
  assert.equal('device_model' in webBody.events[0], false);
  assert.equal('os_version' in webBody.events[0], false);
});
