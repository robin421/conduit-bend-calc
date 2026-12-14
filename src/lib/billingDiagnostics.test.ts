import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { en, es } from '../i18n/dictionaries.ts';
import type { HistoryStorage } from './historyStore.ts';
import {
  NO_PREVIOUS_PURCHASE_MESSAGE,
  PRO_SKU,
  PURCHASE_MESSAGE_KEYS,
  SKU_UNAVAILABLE_MESSAGE,
  billingResponseFromError,
  isRecoverableBillingResponse,
  purchaseErrorMessage,
  purchaseMessageKey,
  type IapGateway,
  type IapPurchaseInfo,
} from './iap.ts';
import type { GrowthEvent, GrowthEventParams } from './growthEvents.ts';
import { buildPaywallPriceStatusParams } from './paywallTelemetry.ts';
import { createProStore } from './proStore.ts';

function nativeError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

test('billingResponseFromError 区分被合并成同一 E_* 码的 Billing 响应码', () => {
  assert.equal(billingResponseFromError(nativeError('E_SERVICE_ERROR',
    'Billing is unavailable. This may be a problem with your device, or the Play Store may be down.')), 'BILLING_UNAVAILABLE');
  assert.equal(billingResponseFromError(nativeError('E_SERVICE_ERROR',
    'The service is unreachable. This may be your internet connection, or the Play Store may be down.')), 'SERVICE_UNAVAILABLE');
  assert.equal(billingResponseFromError(nativeError('E_NETWORK_ERROR',
    'The service is disconnected (check your internet connection.)')), 'SERVICE_DISCONNECTED');
  assert.equal(billingResponseFromError(nativeError('E_NETWORK_ERROR',
    'You have problem with network connection.')), 'NETWORK_ERROR');
  assert.equal(billingResponseFromError(nativeError('E_NOT_PREPARED',
    'Google Play Services are not available on this device')), 'PLAY_SERVICES_UNAVAILABLE');
  assert.equal(billingResponseFromError(new Error('IAP connection unavailable')), 'CONNECTION_FALSE');
  assert.equal(billingResponseFromError(new Error('something else')), 'OTHER');
  assert.equal(billingResponseFromError({}), 'OTHER');
  assert.equal(billingResponseFromError(undefined), undefined);
});

test('Billing 文案前缀与已安装的 react-native-iap 原生源码一致', () => {
  let playUtils: string;
  try {
    playUtils = readFileSync('node_modules/react-native-iap/android/src/play/java/com/dooboolab/rniap/PlayUtils.kt', 'utf8');
  } catch {
    return; // 未安装依赖的环境跳过
  }
  for (const prefix of ['The service is disconnected', 'You have problem with network connection',
    'The service is unreachable', 'Billing is unavailable']) {
    assert.ok(playUtils.includes(prefix), `PlayUtils.kt 缺少文案：${prefix}`);
  }
});

test('商店层所有英文提示都有 en/es 翻译', () => {
  const emitted = [
    SKU_UNAVAILABLE_MESSAGE,
    NO_PREVIOUS_PURCHASE_MESSAGE,
    ...['E_USER_CANCELLED', 'E_NETWORK_ERROR', 'E_DEFERRED_PAYMENT', undefined].map(purchaseErrorMessage),
  ];
  // proStore.ts 中的内联字符串也必须收录。
  const source = readFileSync('src/lib/proStore.ts', 'utf8');
  for (const match of source.matchAll(/message: (?:[^']*\? )?'([^']+)'(?: : '([^']+)')?/g)) {
    emitted.push(match[1]);
    if (match[2]) emitted.push(match[2]);
  }
  for (const match of source.matchAll(/'(Payment pending\. Complete payment before restoring Pro\.)'/g)) emitted.push(match[1]);
  for (const message of emitted) {
    const key = purchaseMessageKey(message);
    assert.ok(key, `缺少本地化：${message}`);
    assert.equal(en[key], message, `en 文案应与商店层英文一致：${message}`);
    assert.ok(es[key] && es[key] !== message, `缺少西语：${message}`);
  }
  assert.equal(Object.keys(PURCHASE_MESSAGE_KEYS).length >= 10, true);
  assert.equal(purchaseMessageKey('unknown text'), null);
  assert.equal(purchaseMessageKey(null), null);
});

function memoryStorage(): HistoryStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => Promise.resolve(data.get(key) ?? null),
    setItem: (key, value) => { data.set(key, value); return Promise.resolve(); },
    removeItem: (key) => { data.delete(key); return Promise.resolve(); },
  };
}

function gateway(initError: unknown, fetchError?: unknown): IapGateway {
  return {
    init: () => (initError ? Promise.reject(initError) : Promise.resolve()),
    end: () => Promise.resolve(),
    fetchProduct: () => (fetchError ? Promise.reject(fetchError) : Promise.resolve({ productId: PRO_SKU, localizedPrice: '$9.99' })),
    requestPurchase: () => Promise.resolve(),
    finishPurchase: () => Promise.resolve(),
    getPurchasedSkus: () => Promise.resolve([]),
    getPurchases: (): Promise<IapPurchaseInfo[]> => Promise.resolve([]),
    onPurchaseUpdate: () => () => undefined,
    onPurchaseError: () => () => undefined,
  };
}

function setup(gw: IapGateway) {
  const events: Array<[GrowthEvent, GrowthEventParams]> = [];
  const store = createProStore(memoryStorage(), () => Promise.resolve(gw), {
    onEvent: (name, params) => events.push([name, params]),
    timings: { loadTimeoutMs: 30, autoRetryDelayMs: 0, sleep: () => Promise.resolve() },
  });
  return { store, events };
}

test('连接失败 → 快照与 price_status 带 billing_response + stage=connect', async () => {
  const { store } = setup(gateway(nativeError('E_SERVICE_ERROR',
    'Billing is unavailable. This may be a problem with your device, or the Play Store may be down.')));
  await store.init();
  const snap = store.snapshot();
  assert.equal(snap.skuFailureReason, 'connection_failed');
  assert.equal(snap.skuBillingResponse, 'BILLING_UNAVAILABLE');
  assert.equal(snap.skuFailureStage, 'connect');
  const params = buildPaywallPriceStatusParams({ source: 'direct', scene: 'calibration', action: 'open', loadMs: 5, snapshot: snap });
  assert.equal(params.price_loaded, false);
  assert.equal(params.error_code, 'E_SERVICE_ERROR');
  assert.equal(params.billing_response, 'BILLING_UNAVAILABLE');
  assert.equal(params.stage, 'connect');
});

test('商品查询失败 → stage=query；之后加载成功会清空诊断字段', async () => {
  let failFetch = true;
  const gw = gateway(null);
  gw.fetchProduct = () => (failFetch
    ? Promise.reject(nativeError('E_NETWORK_ERROR', 'You have problem with network connection.'))
    : Promise.resolve({ productId: PRO_SKU, localizedPrice: '$9.99' }));
  const { store } = setup(gw);
  await store.init();
  assert.equal(store.snapshot().skuFailureReason, 'query_failed');
  assert.equal(store.snapshot().skuBillingResponse, 'NETWORK_ERROR');
  assert.equal(store.snapshot().skuFailureStage, 'query');
  failFetch = false;
  await store.refresh();
  const snap = store.snapshot();
  assert.equal(snap.productPrice, '$9.99');
  assert.equal(snap.skuBillingResponse, null);
  assert.equal(snap.skuFailureStage, null);
  const params = buildPaywallPriceStatusParams({ source: 'direct', scene: 'calibration', action: 'retry', loadMs: 5, snapshot: snap });
  assert.equal(params.price_loaded, true);
  assert.equal('billing_response' in params, false);
  assert.equal('stage' in params, false);
});

test('恢复购买连接失败 → pro_restore_result 带 billing_response', async () => {
  const { store, events } = setup(gateway(nativeError('E_NETWORK_ERROR',
    'The service is disconnected (check your internet connection.)')));
  await store.init();
  await store.restore();
  const restore = events.filter(([name]) => name === 'pro_restore_result').at(-1);
  assert.ok(restore);
  assert.equal(restore[1].outcome, 'failed');
  assert.equal(restore[1].billing_response, 'SERVICE_DISCONNECTED');
  assert.equal(restore[1].error_code, 'E_NETWORK_ERROR');
});

test('非可恢复 Billing 错误（BILLING_UNAVAILABLE / FEATURE_NOT_SUPPORTED）停止无意义自动重试', async () => {
  assert.equal(isRecoverableBillingResponse('BILLING_UNAVAILABLE'), false);
  assert.equal(isRecoverableBillingResponse('FEATURE_NOT_SUPPORTED'), false);
  assert.equal(isRecoverableBillingResponse('PLAY_SERVICES_UNAVAILABLE'), false);
  assert.equal(isRecoverableBillingResponse('DEVELOPER_ERROR'), false);
  assert.equal(isRecoverableBillingResponse('SERVICE_DISCONNECTED'), true);
  assert.equal(isRecoverableBillingResponse('NETWORK_ERROR'), true);

  let initCalls = 0;
  const gw = gateway(
    nativeError(
      'E_SERVICE_ERROR',
      'Billing is unavailable. This may be a problem with your device, or the Play Store may be down.',
    ),
  );
  gw.init = () => {
    initCalls += 1;
    return Promise.reject(
      nativeError(
        'E_SERVICE_ERROR',
        'Billing is unavailable. This may be a problem with your device, or the Play Store may be down.',
      ),
    );
  };
  const { store } = setup(gw);
  await store.init();
  assert.equal(initCalls, 1);
  assert.equal(store.snapshot().skuFailureReason, 'connection_failed');
  assert.equal(store.snapshot().skuBillingResponse, 'BILLING_UNAVAILABLE');
  assert.equal(store.snapshot().skuAvailability, 'unknown');
  assert.equal(store.snapshot().productPrice, null);
  // 未加载价格时 buy 必须被拦截，不得发起原生购买
  const buyRes = await store.buy({ source: 'direct', scene: 'calibration' });
  assert.equal(buyRes.ok, false);
});

test('FEATURE_NOT_SUPPORTED（query 阶段）保留诊断字段且不进入可用购买态', async () => {
  const gw = gateway(
    null,
    nativeError('E_SERVICE_ERROR', 'This feature is not available on your device.'),
  );
  const { store } = setup(gw);
  await store.init();
  const snap = store.snapshot();
  assert.equal(snap.skuFailureReason, 'query_failed');
  assert.equal(snap.skuBillingResponse, 'FEATURE_NOT_SUPPORTED');
  assert.equal(snap.skuFailureStage, 'query');
  assert.equal(snap.skuAvailability, 'unknown');
  assert.equal(snap.productPrice, null);
});
