import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { HistoryStorage } from './historyStore.ts';
import {
  parseCachedProPrice,
  PRO_ENTITLEMENT_STORAGE_KEY,
  PRO_PRICE_STORAGE_KEY,
  PRO_SKU,
  resolveDisplayPrice,
  serializeCachedProPrice,
  serializeProEntitlement,
  shouldAutoRetryStoreLoad,
  storeFailureKind,
  type IapGateway,
  type IapPurchaseInfo,
} from './iap.ts';
import type { GrowthEvent, GrowthEventParams } from './growthEvents.ts';
import { createProStore, STORE_AUTO_RETRY_DELAYS_MS } from './proStore.ts';

type MemoryStorage = HistoryStorage & { data: Map<string, string> };

function memoryStorage(): MemoryStorage {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => Promise.resolve(data.get(key) ?? null),
    setItem: (key, value) => { data.set(key, value); return Promise.resolve(); },
    removeItem: (key) => { data.delete(key); return Promise.resolve(); },
  };
}

const NATIVE_ERRORS = {
  network: ['E_NETWORK_ERROR', 'You have problem with network connection.'],
  disconnected: ['E_NETWORK_ERROR', 'The service is disconnected (check your internet connection.)'],
  billingUnavailable: ['E_SERVICE_ERROR', 'Billing is unavailable. This may be a problem with your device, or the Play Store may be down.'],
  featureNotSupported: ['E_SERVICE_ERROR', 'This feature is not available on your device.'],
} as const;
type Failure = keyof typeof NATIVE_ERRORS | 'hang';

function fail(kind: Failure): Promise<never> {
  if (kind === 'hang') return new Promise<never>(() => undefined);
  const [code, message] = NATIVE_ERRORS[kind];
  return Promise.reject(Object.assign(new Error(message), { code }));
}

/** 模拟原生层：endConnection 清空商品信息，没查过商品就购买会报错。 */
class FakePlay implements IapGateway {
  connect: Failure | null = null;
  query: Failure | null = null;
  price = '$4.99';
  owned: IapPurchaseInfo[] = [];
  log: string[] = [];
  private skuLoaded = false;
  private update: ((purchase: IapPurchaseInfo) => void) | null = null;

  init(): Promise<void> { this.log.push('init'); return this.connect ? fail(this.connect) : Promise.resolve(); }
  end(): Promise<void> { this.log.push('end'); this.skuLoaded = false; return Promise.resolve(); }
  async fetchProducts() {
    const product = await this.fetchProduct();
    return product ? [product] : [];
  }

  fetchProduct(): Promise<{ productId: string; localizedPrice: string } | null> {
    this.log.push('fetch');
    if (this.query) return fail(this.query);
    this.skuLoaded = true;
    return Promise.resolve({ productId: PRO_SKU, localizedPrice: this.price });
  }
  requestPurchase(): Promise<void> {
    this.log.push('purchase');
    return this.skuLoaded ? Promise.resolve() : Promise.reject(new Error('The sku was not found.'));
  }
  finishPurchase(): Promise<void> { return Promise.resolve(); }
  getPurchasedSkus(): Promise<string[]> { return Promise.resolve([]); }
  getPurchases(): Promise<IapPurchaseInfo[]> {
    return this.connect || this.query ? fail('network') : Promise.resolve(this.owned);
  }
  onPurchaseUpdate(cb: (purchase: IapPurchaseInfo) => void): () => void { this.update = cb; return () => undefined; }
  onPurchaseError(): () => void { return () => undefined; }
  complete(): void { this.update?.({ productId: PRO_SKU, purchaseToken: 't', isPending: false, isPurchased: true }); }
  count(name: string): number { return this.log.filter((entry) => entry === name).length; }
}

const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve)); };

function setup(play: FakePlay, storage = memoryStorage()) {
  const events: Array<[GrowthEvent, GrowthEventParams]> = [];
  const phases: string[] = [];
  const waits: Array<{ ms: number; wake: () => void }> = [];
  const store = createProStore(storage, () => Promise.resolve(play), {
    onEvent: (name, params) => events.push([name, params]),
    timings: {
      loadTimeoutMs: 20,
      sleep: (ms) => new Promise<void>((resolve) => { waits.push({ ms, wake: resolve }); }),
    },
  });
  store.subscribe(() => phases.push(store.snapshot().phase));
  /** 让最近一次等待到点，并等那次查询结束。 */
  const elapse = async () => {
    waits.at(-1)?.wake();
    await settle();
    if (play.connect === 'hang' || play.query === 'hang') await new Promise((resolve) => setTimeout(resolve, 60));
  };
  return { store, storage, events, phases, waits, elapse };
}

test('重试间隔固定为 2、5、15 秒', () => {
  assert.deepEqual([...STORE_AUTO_RETRY_DELAYS_MS], [2_000, 5_000, 15_000]);
});

for (const [name, apply] of [
  ['连不上', (play: FakePlay) => { play.connect = 'network'; }],
  ['连接断开', (play: FakePlay) => { play.query = 'disconnected'; }],
  ['查询时网络错误', (play: FakePlay) => { play.query = 'network'; }],
  ['超时', (play: FakePlay) => { play.connect = 'hang'; }],
] as const) {
  test(`${name}：按 2、5、15 秒重试 3 次后停止`, async () => {
    const play = new FakePlay();
    apply(play);
    const { store, waits, elapse } = setup(play);
    await store.init();
    assert.equal(store.snapshot().skuAttempt, 1);
    assert.equal(store.snapshot().skuRetryPending, true);
    for (let i = 0; i < 3; i++) await elapse();
    assert.deepEqual(waits.map((wait) => wait.ms), [2_000, 5_000, 15_000]);
    assert.equal(play.count('init'), 4);
    assert.equal(store.snapshot().skuAttempt, 4);
    assert.equal(store.snapshot().skuRetryPending, false);
  });
}

for (const kind of ['billingUnavailable', 'featureNotSupported'] as const) {
  for (const stage of ['connect', 'query'] as const) {
    test(`${kind}（${stage} 阶段）不自动重试`, async () => {
      const play = new FakePlay();
      play[stage] = kind;
      const { store, waits } = setup(play);
      await store.init();
      await settle();
      assert.equal(waits.length, 0);
      assert.equal(play.count('init'), 1);
      assert.equal(store.snapshot().skuRetryPending, false);
    });
  }
}

test('网络恢复后，后台重试拿到价格，期间不闪回加载状态', async () => {
  const play = new FakePlay();
  play.query = 'network';
  const { store, phases, elapse } = setup(play);
  await store.init();
  await elapse();
  phases.length = 0;
  play.query = null;
  await elapse();
  const snap = store.snapshot();
  assert.equal(snap.productPrice, '$4.99');
  assert.equal(snap.skuAttempt, 3);
  assert.equal(snap.skuFailureReason, null);
  assert.equal(snap.skuRetryPending, false);
  assert.equal(phases.includes('loading'), false);
});

test('连接断开后的重试会先断开旧连接再重连；单纯查询出错不断开', async () => {
  const dropped = new FakePlay();
  dropped.query = 'disconnected';
  const a = setup(dropped);
  await a.store.init();
  await a.elapse();
  assert.equal(dropped.count('end'), 1);

  const offline = new FakePlay();
  offline.query = 'network';
  const b = setup(offline);
  await b.store.init();
  await b.elapse();
  assert.equal(offline.count('end'), 0);
});

test('手动重试会取代还在等待的自动重试，不会多查一轮', async () => {
  const play = new FakePlay();
  play.query = 'network';
  const { store, waits } = setup(play);
  await store.init();
  play.query = null;
  await store.refresh();
  assert.equal(store.snapshot().productPrice, '$4.99');
  waits[0].wake();
  await settle();
  assert.equal(play.count('fetch'), 2);
});

test('查到的价格存到手机；下次启动断网时仍可展示，但不算已加载', async () => {
  const play = new FakePlay();
  const storage = memoryStorage();
  await setup(play, storage).store.init();
  assert.equal(parseCachedProPrice(storage.data.get(PRO_PRICE_STORAGE_KEY) ?? null), '$4.99');

  play.connect = 'network';
  const { store, phases } = setup(play, storage);
  await store.init();
  const snap = store.snapshot();
  assert.equal(snap.productPrice, null);
  assert.equal(snap.skuAvailability, 'unknown');
  assert.deepEqual(resolveDisplayPrice(snap), { price: '$4.99', fromCache: true });
  assert.equal(phases.at(-1), 'idle');
});

test('同一次使用中刷新失败，保留刚查到的价格', async () => {
  const play = new FakePlay();
  const { store } = setup(play);
  await store.init();
  assert.deepEqual(resolveDisplayPrice(store.snapshot()), { price: '$4.99', fromCache: false });
  play.query = 'network';
  await store.refresh();
  assert.deepEqual(resolveDisplayPrice(store.snapshot()), { price: '$4.99', fromCache: true });
});

test('商店明确答复没有商品时，不拿旧价格顶替', () => {
  assert.deepEqual(
    resolveDisplayPrice({ skuAvailability: 'unavailable', productPrice: null, cachedPrice: '$4.99' }),
    { price: null, fromCache: false },
  );
});

test('缓存价格损坏、过长或属于其他商品时忽略', () => {
  assert.equal(parseCachedProPrice(serializeCachedProPrice('4,99 €')), '4,99 €');
  for (const raw of [null, '', 'broken{', '"$4.99"', '{"sku":"other","price":"$1"}', serializeCachedProPrice(' '), serializeCachedProPrice('9'.repeat(41))]) {
    assert.equal(parseCachedProPrice(raw), null);
  }
});

test('显示缓存价格时点购买：先重新查到商品再结账', async () => {
  const play = new FakePlay();
  play.query = 'network';
  const storage = memoryStorage();
  storage.data.set(PRO_PRICE_STORAGE_KEY, serializeCachedProPrice('$4.99'));
  const { store } = setup(play, storage);
  await store.init();
  play.query = null;
  play.price = '$5.99';
  play.log.length = 0;
  const result = await store.buy({ source: 'bender_picker', scene: 'calibration' });
  assert.equal(result.ok, true);
  assert.deepEqual(play.log, ['init', 'fetch', 'purchase']);
  assert.equal(store.snapshot().productPrice, '$5.99');
});

test('显示缓存价格但仍查不到商品：不结账，并记录原因', async () => {
  const play = new FakePlay();
  play.connect = 'network';
  const storage = memoryStorage();
  storage.data.set(PRO_PRICE_STORAGE_KEY, serializeCachedProPrice('$4.99'));
  const { store, events } = setup(play, storage);
  await store.init();
  const result = await store.buy({ source: 'bender_picker', scene: 'calibration', trigger_source: 'bender_picker', entry_point: 'bender_list' });
  assert.equal(result.ok, false);
  assert.equal(play.count('purchase'), 0);
  const blocked = events.find(([name, params]) => name === 'pro_purchase_result' && params.outcome === 'blocked_no_price');
  assert.equal(blocked?.[1].source, 'bender_picker');
  assert.equal(blocked?.[1].trigger_source, 'bender_picker');
  assert.equal(blocked?.[1].entry_point, 'bender_list');
});

test('恢复购买会重建连接：之后点购买先重新查商品', async () => {
  const play = new FakePlay();
  const { store } = setup(play);
  await store.init();
  await store.restore();
  play.log.length = 0;
  assert.equal((await store.buy()).ok, true);
  assert.deepEqual(play.log, ['init', 'fetch', 'purchase']);
});

test('价格有效且连接没动过：结账前重新核对价格', async () => {
  const play = new FakePlay();
  const { store } = setup(play);
  await store.init();
  play.log.length = 0;
  assert.equal((await store.buy()).ok, true);
  assert.deepEqual(play.log, ['init', 'fetch', 'purchase']);
});

test('结账进行中，自动重试和重连都不会打断它', async () => {
  const play = new FakePlay();
  const { store, waits } = setup(play);
  await store.init();
  await store.buy();
  play.query = 'disconnected';
  await store.refresh();
  waits.at(-1)?.wake();
  await settle();
  await store.refresh();
  assert.equal(play.count('end'), 0);
  assert.equal(store.snapshot().phase, 'purchasing');
  play.complete();
  await settle();
  assert.equal(store.getAccess(), 'unlocked');
  assert.equal(store.snapshot().phase, 'purchased');
});

test('已购用户断网：重试用完后权益仍有效，且没有丢失本地记录', async () => {
  for (const apply of [
    (play: FakePlay) => { play.connect = 'network'; },
    (play: FakePlay) => { play.query = 'disconnected'; },
    (play: FakePlay) => { play.connect = 'billingUnavailable'; },
  ]) {
    const play = new FakePlay();
    apply(play);
    const storage = memoryStorage();
    storage.data.set(PRO_ENTITLEMENT_STORAGE_KEY, serializeProEntitlement({ purchased: true }));
    const { store, elapse } = setup(play, storage);
    await store.init();
    for (let i = 0; i < 3; i++) await elapse();
    assert.equal(store.getAccess(), 'unlocked');
    assert.equal(storage.data.get(PRO_ENTITLEMENT_STORAGE_KEY), serializeProEntitlement({ purchased: true }));
  }
});

test('读不到缓存价格时，不影响已购权益', async () => {
  const play = new FakePlay();
  play.connect = 'network';
  const storage = memoryStorage();
  storage.data.set(PRO_ENTITLEMENT_STORAGE_KEY, serializeProEntitlement({ purchased: true }));
  const getItem = storage.getItem;
  storage.getItem = (key) => (key === PRO_PRICE_STORAGE_KEY ? Promise.reject(new Error('disk')) : getItem(key));
  const { store } = setup(play, storage);
  await store.init();
  assert.equal(store.getAccess(), 'unlocked');
});

test('自动重试只针对连不上、断开和超时', () => {
  assert.equal(shouldAutoRetryStoreLoad('timeout', null), true);
  assert.equal(shouldAutoRetryStoreLoad('query_failed', 'NETWORK_ERROR'), true);
  assert.equal(shouldAutoRetryStoreLoad('query_failed', 'SERVICE_DISCONNECTED'), true);
  assert.equal(shouldAutoRetryStoreLoad('connection_failed', 'BILLING_UNAVAILABLE'), false);
  assert.equal(shouldAutoRetryStoreLoad('query_failed', 'FEATURE_NOT_SUPPORTED'), false);
  assert.equal(shouldAutoRetryStoreLoad('product_empty', null), false);
  assert.equal(shouldAutoRetryStoreLoad(null, null), false);
});

test('按失败原因分类说明', () => {
  assert.equal(storeFailureKind('query_failed', 'NETWORK_ERROR'), 'network');
  assert.equal(storeFailureKind('connection_failed', 'SERVICE_DISCONNECTED'), 'network');
  assert.equal(storeFailureKind('connection_failed', null), 'network');
  assert.equal(storeFailureKind('timeout', null), 'network');
  assert.equal(storeFailureKind('connection_failed', 'BILLING_UNAVAILABLE'), 'account');
  assert.equal(storeFailureKind('query_failed', 'FEATURE_NOT_SUPPORTED'), 'update_store');
  assert.equal(storeFailureKind('connection_failed', 'PLAY_SERVICES_UNAVAILABLE'), 'unsupported_device');
  assert.equal(storeFailureKind('product_empty', null), 'product_missing');
  assert.equal(storeFailureKind('query_failed', 'DEVELOPER_ERROR'), 'generic');
  assert.equal(storeFailureKind(null, null), 'generic');
});
