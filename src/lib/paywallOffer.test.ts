import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeEventProperties } from './amplitudeCore.ts';
import { PRO_SKU } from './iap.ts';
import { offsetContext, paywallOffer } from './paywallOffer.ts';
import { buildPaywallPriceStatusParams } from './paywallTelemetry.ts';
import { parsePendingProTask } from './pendingProTaskStore.ts';
import { normalizeProSource, proIntentForSource, resolveProEntryPoint, sceneForIntent } from './proFlow.ts';
import { PRO_PASS_SKU } from './proPass.ts';
import { formatLength } from './units.ts';

const both = { lifetimePriceAvailable: true, passPriceAvailable: true, productPrice: 'MX$105', passPrice: 'MX$46' };

test('两个商品可用时默认买断，切换后按钮金额与商品一致', () => {
  const initial = paywallOffer(both, false, null);
  assert.equal(initial.shown, 'both');
  assert.deepEqual([initial.productId, initial.price], [PRO_SKU, 'MX$105']);
  const selected = paywallOffer(both, false, 'pass');
  assert.deepEqual([selected.productId, selected.price], [PRO_PASS_SKU, 'MX$46']);
});

test('只有通行证可以购买时正常展示，升级买断时绝不改买通行证', () => {
  const single = { ...both, lifetimePriceAvailable: false };
  assert.equal(paywallOffer(single, false, null).productId, PRO_PASS_SKU);
  assert.equal(paywallOffer(single, true, null).productId, null);
  assert.equal(paywallOffer(single, false, 'lifetime').productId, null);
  const lifetimeOnly = { ...both, passPriceAvailable: false };
  assert.equal(paywallOffer(lifetimeOnly, false, null).productId, PRO_SKU);
  assert.equal(paywallOffer(lifetimeOnly, false, 'pass').productId, null);
  const none = paywallOffer({ ...single, passPriceAvailable: false }, false, null);
  assert.equal(none.shown, 'none');
  assert.equal(none.price, null);
});

test('对比任务可以从待付款中恢复，用户的实际尺寸只保留在计算页', () => {
  const source = normalizeProSource('angle_compare');
  const intent = proIntentForSource(source);
  assert.deepEqual(intent, { kind: 'angle_compare' });
  assert.equal(resolveProEntryPoint(undefined, source), source);
  assert.equal(sceneForIntent(intent), source);
  assert.deepEqual(parsePendingProTask(JSON.stringify({ id: 'a', intent: { ...intent, height: 6, angle: 30 } })),
    { id: 'a', intent });
  const old = { heightText: '6', angle: 30, inputUnit: 'decimal' };
  const current = { ...old, heightText: '8', angle: 45 };
  assert.deepEqual(offsetContext(current, 'metric'), { height: formatLength(8, 'metric'), angle: 45 });
  for (const bad of [null, {}, { ...old, angle: 31 }, { ...old, heightText: '' }, { ...old, obstacleDistanceText: 'bad' }]) {
    assert.equal(offsetContext(bad, 'fractional'), null);
  }
});

test('通行证单独成功不会记为买断取价成功，分析属性过滤尺寸和支付信息', () => {
  const event = buildPaywallPriceStatusParams({
    source: 'angle_compare', scene: 'angle_compare', action: 'open', loadMs: 32,
    snapshot: { skuAvailability: 'unavailable', productPrice: null, passPrice: 'MX$46',
      skuErrorCode: null, skuFailureReason: 'product_empty' },
  });
  assert.equal(event.price_loaded, false);
  assert.equal(event.pass_price_loaded, true);
  assert.deepEqual(sanitizeEventProperties({ plans_shown: 'pass', pass_price_loaded: true,
    height: 6, angle: 45, receipt: 'hidden', purchaseToken: 'hidden', orderId: 'hidden' }),
    { plans_shown: 'pass', pass_price_loaded: true });
});

test('新版漏斗只保留分类属性，不上报尺寸、支付记录或自由文本', () => {
  const labels = { pro_experience: 'task_v1', check_scope: 'clearance_and_mark', has_alternative: true,
    difference_shown: false, selected_plan: 'pass', plans_shown: 'both' };
  assert.deepEqual(sanitizeEventProperties({ ...labels, obstacleInches: 10, heightText: '6', angle: 30,
    spacingInches: 12, purchaseToken: 'secret', user_note: 'not for analytics' }), labels);
});
