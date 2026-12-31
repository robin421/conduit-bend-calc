import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PRO_SKU } from './iap.ts';
import {
  buildPaywallBuyTapParams,
  buildPaywallDismissParams,
  buildPaywallPriceStatusParams,
  buildPaywallRetryTapParams,
  buildPaywallSkuLoadedParams,
  buildPaywallViewedExtra,
  createPaywallImpressions,
  isAwaitingAutoRetry,
  isPaywallSkuPending,
  paywallContextParams,
  shouldEmitPaywallDismiss,
  shouldEmitPaywallSkuLoaded,
} from './paywallTelemetry.ts';

test('shouldEmitPaywallDismiss：未解锁时仅允许上报一次，已解锁不上报', () => {
  assert.equal(shouldEmitPaywallDismiss({ alreadyDismissed: false, access: 'locked' }), true);
  assert.equal(shouldEmitPaywallDismiss({ alreadyDismissed: true, access: 'locked' }), false);
  assert.equal(shouldEmitPaywallDismiss({ alreadyDismissed: false, access: 'unlocked' }), false);
});

test('shouldEmitPaywallSkuLoaded：从 loading/unknown 变为 available/unavailable 时触发一次', () => {
  assert.equal(
    isPaywallSkuPending({
      initialized: false,
      phase: 'loading',
      skuAvailability: 'unknown',
      productPrice: null,
    }),
    true,
  );
  assert.equal(
    shouldEmitPaywallSkuLoaded({
      alreadyReported: false,
      sawPendingOrUnknown: true,
      snapshot: {
        initialized: true,
        phase: 'idle',
        skuAvailability: 'available',
        productPrice: '$4.99',
      },
    }),
    true,
  );
  assert.equal(
    shouldEmitPaywallSkuLoaded({
      alreadyReported: false,
      sawPendingOrUnknown: true,
      snapshot: {
        initialized: true,
        phase: 'idle',
        skuAvailability: 'unavailable',
        productPrice: null,
      },
    }),
    true,
  );
  // 已经上报过不再重复触发
  assert.equal(
    shouldEmitPaywallSkuLoaded({
      alreadyReported: true,
      sawPendingOrUnknown: true,
      snapshot: {
        initialized: true,
        phase: 'idle',
        skuAvailability: 'available',
        productPrice: '$4.99',
      },
    }),
    false,
  );
  // 挂载时已就绪（从未经历 loading/unknown）不重复补发
  assert.equal(
    shouldEmitPaywallSkuLoaded({
      alreadyReported: false,
      sawPendingOrUnknown: false,
      snapshot: {
        initialized: true,
        phase: 'idle',
        skuAvailability: 'available',
        productPrice: '$4.99',
      },
    }),
    false,
  );
  // 仍在加载或状态未知时不触发
  assert.equal(
    shouldEmitPaywallSkuLoaded({
      alreadyReported: false,
      sawPendingOrUnknown: true,
      snapshot: {
        initialized: true,
        phase: 'loading',
        skuAvailability: 'available',
        productPrice: '$4.99',
      },
    }),
    false,
  );
});

test('Paywall 事件参数构造：包含完整诊断字段与 product_id', () => {
  assert.deepEqual(
    buildPaywallViewedExtra({
      scene: 'calibration',
      skuAvailability: 'available',
      productPrice: '$4.99',
    }),
    { scene: 'calibration', sku_status: 'available', price_loaded: true },
  );

  assert.deepEqual(
    buildPaywallSkuLoadedParams({
      source: 'calibration',
      scene: 'calibration',
      skuAvailability: 'unavailable',
      productPrice: null,
    }),
    {
      source: 'calibration',
      scene: 'calibration',
      sku_status: 'unavailable',
      price_loaded: false,
    },
  );

  assert.deepEqual(
    buildPaywallDismissParams({
      source: 'calibration',
      scene: 'calibration',
      skuAvailability: 'available',
      dismissMethod: 'back',
    }),
    {
      source: 'calibration',
      scene: 'calibration',
      sku_status: 'available',
      dismiss_method: 'back',
    },
  );

  assert.deepEqual(
    buildPaywallBuyTapParams({
      source: 'calibration',
      scene: 'calibration',
      skuAvailability: 'available',
      productPrice: '$4.99',
    }),
    {
      source: 'calibration',
      scene: 'calibration',
      sku_status: 'available',
      price_loaded: true,
      product_id: PRO_SKU,
    },
  );

  assert.deepEqual(
    buildPaywallRetryTapParams({
      source: 'calibration',
      scene: 'calibration',
      skuAvailability: 'unknown',
    }),
    {
      source: 'calibration',
      scene: 'calibration',
      sku_status: 'unknown',
    },
  );
});

test('Paywall 事件参数构造：透传 has_personal_data 与 has_hidden_history 布尔维度', () => {
  assert.deepEqual(
    buildPaywallViewedExtra({
      scene: 'calibration',
      skuAvailability: 'available',
      productPrice: '$4.99',
      hasPersonalData: true,
      hasHiddenHistory: false,
    }),
    {
      scene: 'calibration',
      sku_status: 'available',
      price_loaded: true,
      has_personal_data: true,
      has_hidden_history: false,
    },
  );

  assert.deepEqual(
    buildPaywallBuyTapParams({
      source: 'offset_calibration',
      scene: 'calibration',
      skuAvailability: 'available',
      productPrice: '$4.99',
      hasPersonalData: true,
      hasHiddenHistory: true,
    }),
    {
      source: 'offset_calibration',
      scene: 'calibration',
      sku_status: 'available',
      price_loaded: true,
      product_id: PRO_SKU,
      has_personal_data: true,
      has_hidden_history: true,
    },
  );

  assert.deepEqual(
    buildPaywallDismissParams({
      source: 'history_limit',
      scene: 'history',
      skuAvailability: 'available',
      dismissMethod: 'button',
      hasPersonalData: false,
      hasHiddenHistory: true,
    }),
    {
      source: 'history_limit',
      scene: 'history',
      sku_status: 'available',
      dismiss_method: 'button',
      has_personal_data: false,
      has_hidden_history: true,
    },
  );
});

test('来源属性：保留 source，同时带 trigger_source、scene 和 entry_point', () => {
  assert.deepEqual(
    paywallContextParams({ source: 'direct', scene: 'calibration', entryPoint: 'settings' }),
    { source: 'direct', trigger_source: 'direct', scene: 'calibration', entry_point: 'settings' },
  );
});

test('价格状态：显示缓存价格不算加载成功，并带尝试次数和等待时间', () => {
  const offline = {
    skuAvailability: 'unknown', productPrice: null, cachedPrice: '$4.99',
    skuFailureReason: 'query_failed', skuErrorCode: 'E_NETWORK_ERROR', skuAttempt: 1, skuRetryPending: true,
  } as const;
  const params = buildPaywallPriceStatusParams({
    source: 'bender_picker', scene: 'calibration', action: 'open', loadMs: 300, waitMs: 300.6, snapshot: offline,
  });
  assert.equal(params.price_loaded, false);
  assert.equal(params.from_cache, true);
  assert.equal(params.attempt, 1);
  assert.equal(params.wait_ms, 301);

  const recovered = buildPaywallPriceStatusParams({
    source: 'bender_picker', scene: 'calibration', action: 'auto_retry', loadMs: 7300, waitMs: 7300,
    snapshot: { ...offline, skuAvailability: 'available', productPrice: '$4.99', skuFailureReason: null, skuErrorCode: null, skuAttempt: 3, skuRetryPending: false },
  });
  assert.equal(recovered.price_loaded, true);
  assert.equal(recovered.from_cache, false);
  assert.equal(recovered.attempt, 3);
  assert.equal(recovered.action, 'auto_retry');
});

test('只有没拿到价格且还会自动重试时，才等结果补报', () => {
  const base = { skuAvailability: 'unknown', productPrice: null, skuFailureReason: 'timeout', skuErrorCode: null } as const;
  assert.equal(isAwaitingAutoRetry({ ...base, skuRetryPending: true }), true);
  assert.equal(isAwaitingAutoRetry({ ...base, skuRetryPending: false }), false);
  assert.equal(isAwaitingAutoRetry({ ...base, productPrice: '$4.99', skuRetryPending: true }), false);
});

test('方案区按每次进入和实际显示的方案组合去重，未取价、等待付款和重绘不虚增', () => {
  const seen = createPaywallImpressions();
  const both = { shown: 'both', selected: 'lifetime' } as const;
  assert.equal(seen.plans({ shown: 'none', selected: null }, false, true), null);
  assert.equal(seen.plans(both, true, false), null);
  assert.deepEqual(seen.plans(both, true, true), {
    plans_shown: 'both', selected_plan: 'lifetime', difference_shown: true,
  });
  assert.equal(seen.plans({ ...both, selected: 'pass' }, true, true), null);
  assert.equal(seen.plans(both, false, true), null);
  assert.deepEqual(seen.plans({ shown: 'pass', selected: null }, true, true), {
    plans_shown: 'pass', selected_plan: 'none', difference_shown: false,
  });
  assert.ok(createPaywallImpressions().plans(both, true, true));
});

test('完整权益与常见问题独立统计，每次打开付费页分别最多记一次', () => {
  const seen = createPaywallImpressions();
  assert.deepEqual(seen.details('features'), { action: 'features' });
  assert.equal(seen.details('features'), null);
  assert.deepEqual(seen.details('faq'), { action: 'faq' });
  assert.equal(seen.details('faq'), null);
});
