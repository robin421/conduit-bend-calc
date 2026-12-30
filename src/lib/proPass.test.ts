import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createBenderProfileStore, isPassLocked, parseProfileState, PROFILE_STORAGE_KEY } from './benderProfileStore.ts';
import type { GrowthEvent, GrowthEventParams } from './growthEvents.ts';
import {
  PRO_ENTITLEMENT_STORAGE_KEY,
  PRO_SKU,
  serializeProEntitlement,
  type IapGateway,
  type IapProduct,
  type IapPurchaseError,
  type IapPurchaseInfo,
} from './iap.ts';
import { specToProfile, standardProfiles, type BenderProfile } from './profile.ts';
import {
  comparePlans,
  isPassActive,
  multiplyPriceText,
  parseProPass,
  passDaysLeft,
  passExpiresAt,
  PRO_PASS_SKU,
  PRO_PASS_STORAGE_KEY,
  serializeProPass,
} from './proPass.ts';
import { createProStore } from './proStore.ts';

const DAY = 86_400_000;
const START = 1_800_000_000_000;

function memory(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => { data.set(key, value); },
    removeItem: async (key: string) => { data.delete(key); },
  };
}

/** 模拟 Google Play：已拥有的商品不能再买，消耗后才可以。 */
class FakePlay implements IapGateway {
  owned: IapPurchaseInfo[] = [];
  requested: string[] = [];
  consumed: string[] = [];
  acknowledged: string[] = [];
  offline = false;
  passListed = true;
  private onUpdate: (purchase: IapPurchaseInfo) => void = () => undefined;
  private onError: (error: IapPurchaseError) => void = () => undefined;

  async init() { if (this.offline) throw new Error('offline'); }
  async fetchProduct() { return assert.fail('应当一次查询两个商品'); }
  async fetchProducts(skus: string[]): Promise<IapProduct[]> {
    const products: IapProduct[] = [
      { productId: PRO_SKU, localizedPrice: '$9.99', priceMicros: 9_990_000, currency: 'USD' },
      ...(this.passListed
        ? [{ productId: PRO_PASS_SKU, localizedPrice: '$3.99', priceMicros: 3_990_000, currency: 'USD' }] : []),
    ];
    return products.filter((product) => skus.includes(product.productId));
  }
  async requestPurchase(sku: string) {
    if (this.owned.some((item) => item.productId === sku)) throw { code: 'E_ALREADY_OWNED' };
    this.requested.push(sku);
  }
  async finishPurchase(purchase: IapPurchaseInfo) { this.acknowledged.push(purchase.purchaseToken ?? ''); }
  async consumePurchase(purchase: IapPurchaseInfo) {
    this.consumed.push(purchase.purchaseToken ?? '');
    this.owned = this.owned.filter((item) => item.purchaseToken !== purchase.purchaseToken);
  }
  async getPurchases() { return [...this.owned]; }
  async getPurchasedSkus() { return this.owned.map((item) => item.productId); }
  onPurchaseUpdate(cb: (purchase: IapPurchaseInfo) => void) { this.onUpdate = cb; return () => undefined; }
  onPurchaseError(cb: (error: IapPurchaseError) => void) { this.onError = cb; return () => undefined; }
  complete(purchase: IapPurchaseInfo) { this.owned.push(purchase); this.onUpdate(purchase); }
  fail(code: string) { this.onError({ code, message: '' }); }
}

const pass = (purchasedAt: number, token = `pass-${purchasedAt}`): IapPurchaseInfo =>
  ({ productId: PRO_PASS_SKU, purchaseToken: token, purchasedAt, isPurchased: true, isPending: false });
const lifetime: IapPurchaseInfo =
  { productId: PRO_SKU, purchaseToken: 'life', purchasedAt: START, isPurchased: true, isPending: false };

function setup(seed: Record<string, string> = {}, play = new FakePlay()) {
  const clock = { now: START };
  const events: Array<[GrowthEvent, GrowthEventParams]> = [];
  const isPro: boolean[] = [];
  const storage = memory(seed);
  const store = createProStore(storage, () => Promise.resolve(play), {
    now: () => clock.now,
    onEvent: (name, params) => events.push([name, params]),
    onUserProperties: (props) => isPro.push(props.is_pro),
    timings: { loadTimeoutMs: 50, sleep: () => new Promise<void>(() => undefined) },
  });
  return { store, play, clock, storage, events, isPro };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('到期时间按购买时间加 30 天算，边界和损坏的缓存都安全', () => {
  assert.equal(isPassActive(null, START), false);
  assert.equal(isPassActive(START, START + 30 * DAY - 1), true);
  assert.equal(isPassActive(START, START + 30 * DAY), false);
  assert.equal(passDaysLeft(passExpiresAt(START), START), 30);
  assert.equal(passDaysLeft(passExpiresAt(START), START + 30 * DAY - 1), 1);
  assert.equal(passDaysLeft(passExpiresAt(START), START + 31 * DAY), 0);
  assert.equal(parseProPass(serializeProPass(START)), START);
  for (const raw of [null, '', 'broken', '1', '{}', '{"purchasedAt":"soon"}', '{"purchasedAt":-1}']) {
    assert.equal(parseProPass(raw), null);
  }
});

test('方案对比只说严格成立的话，价格不全、币种不同或没有优势时不说', () => {
  const usd = (priceMicros: number) =>
    ({ priceMicros, currency: 'USD', localizedPrice: `$${(priceMicros / 1_000_000).toFixed(2)}` });
  assert.deepEqual(comparePlans(usd(9_990_000), usd(3_990_000)),
    { passesToMatch: 3, yearlySavingsPercent: 79, yearlyPassPrice: '$47.88' });
  assert.deepEqual(comparePlans(usd(4_990_000), usd(3_990_000)),
    { passesToMatch: 2, yearlySavingsPercent: 89, yearlyPassPrice: '$47.88' });
  // 刚好 3 倍时“不到 3 张”不成立，要说“不到 4 张”。
  assert.equal(comparePlans(usd(9_000_000), usd(3_000_000))?.passesToMatch, 4);
  assert.deepEqual(comparePlans(usd(2_000_000), usd(3_000_000)), 
    { passesToMatch: null, yearlySavingsPercent: 94, yearlyPassPrice: '$36.00' });
  assert.deepEqual(comparePlans(usd(90_000_000), usd(3_000_000)), 
    { passesToMatch: null, yearlySavingsPercent: null, yearlyPassPrice: null });
  assert.equal(comparePlans(usd(9_990_000), { priceMicros: 70_000_000, currency: 'MXN' }), null);
  assert.equal(comparePlans(usd(9_990_000), null), null);
  assert.equal(comparePlans({}, usd(3_990_000)), null);
});

test('12 张通行证的总价沿用商店的写法；数字对不上就不显示', () => {
  const cases: Array<[string, number, string | null]> = [
    ['US$3.99', 3_990_000, 'US$47.88'],
    ['3,99 €', 3_990_000, '47,88 €'],
    ['MX$39.00', 39_000_000, 'MX$468.00'],
    ['MX$139.00', 139_000_000, 'MX$1,668.00'],
    ['COP 8.500,00', 8_500_000_000, 'COP 102.000,00'],
    ['CLP 1.990', 1_990_000_000, 'CLP 23.880'],
    ['1 990,50 ₽', 1_990_500_000, '23 886,00 ₽'],
    ['¥480', 480_000_000, '¥5,760'],
    ['$0.99', 990_000, '$11.88'],
    ['$3.99', 4_990_000, null],
    ['٣٫٩٩', 3_990_000, null],
    ['', 3_990_000, null],
  ];
  for (const [text, micros, expected] of cases) assert.equal(multiplyPriceText(text, micros, 12), expected, text);
});

test('买通行证 → 解锁并记下到期时间；事件带通行证的商品号', async () => {
  const { store, play, storage, events, isPro } = setup();
  await store.init();
  assert.equal(store.snapshot().passPrice, '$3.99');
  assert.deepEqual(store.snapshot().planComparison, 
    { passesToMatch: 3, yearlySavingsPercent: 79, yearlyPassPrice: '$47.88' });
  assert.equal((await store.buy(undefined, PRO_PASS_SKU)).ok, true);
  assert.equal(store.getAccess(), 'locked', '付款完成前不解锁');
  play.complete(pass(START));
  await settle();
  const snap = store.snapshot();
  assert.equal(snap.access, 'unlocked');
  assert.equal(snap.plan, 'pass');
  assert.equal(snap.phase, 'purchased');
  assert.equal(snap.passExpiresAt, START + 30 * DAY);
  assert.equal(parseProPass(storage.data.get(PRO_PASS_STORAGE_KEY) ?? null), START);
  assert.equal(storage.data.has(PRO_ENTITLEMENT_STORAGE_KEY), false, '不能写成买断');
  assert.deepEqual(play.acknowledged, [`pass-${START}`]);
  assert.deepEqual(play.consumed, []);
  assert.deepEqual(events.map(([name, params]) => [name, params.product_id]), [
    ['pro_checkout_started', PRO_PASS_SKU],
    ['pro_purchase_result', PRO_PASS_SKU],
    ['pro_entitlement_granted', PRO_PASS_SKU],
  ]);
  assert.equal(isPro.at(-1), true);
});

test('到期只在回到前台时生效；离线也按本机记录判断', async () => {
  const { store, play, clock, isPro } = setup({ [PRO_PASS_STORAGE_KEY]: serializeProPass(START) });
  play.owned = [pass(START)];
  await store.init();
  assert.equal(store.snapshot().plan, 'pass');
  clock.now = START + 30 * DAY;
  assert.equal(store.getAccess(), 'unlocked', '算到一半不突然锁住');
  play.offline = true;
  await store.refresh();
  assert.equal(store.getAccess(), 'locked');
  assert.equal(store.snapshot().passExpired, true);
  assert.equal(isPro.at(-1), false);
});

test('重装后恢复：没到期的恢复解锁，已到期的说明原因', async () => {
  const active = setup();
  active.play.owned = [pass(START - 10 * DAY)];
  await active.store.init();
  assert.equal(active.store.snapshot().plan, 'pass', '启动时自动恢复');
  assert.equal(active.store.snapshot().passExpiresAt, START + 20 * DAY);
  assert.equal((await active.store.restore()).found, true);
  assert.equal(active.events.at(-1)?.[1].outcome, 'found');

  const ended = setup();
  ended.play.owned = [pass(START - 40 * DAY)];
  await ended.store.init();
  const result = await ended.store.restore();
  assert.equal(result.found, false);
  assert.equal(result.message, 'Your 30-day pass has ended.');
  assert.equal(ended.store.getAccess(), 'locked');
  assert.deepEqual(ended.play.consumed, [], '到期时不自动消耗，手机时间调错后还能改回来');
});

test('到期后再买：先消耗旧的一张，再发起新的购买', async () => {
  const { store, play } = setup();
  play.owned = [pass(START - 40 * DAY, 'old')];
  await store.init();
  assert.equal((await store.buy(undefined, PRO_PASS_SKU)).ok, true);
  assert.deepEqual(play.consumed, ['old']);
  assert.deepEqual(play.requested, [PRO_PASS_SKU]);
  play.complete(pass(START, 'new'));
  await settle();
  assert.equal(store.snapshot().plan, 'pass');
  assert.equal(store.snapshot().passExpiresAt, START + 30 * DAY);
});

test('再买前发现另一台设备刚买过：直接沿用，不重复扣款', async () => {
  const { store, play } = setup();
  play.owned = [pass(START - 40 * DAY, 'old')];
  await store.init();
  play.owned = [pass(START - DAY, 'other-device')];
  assert.equal((await store.buy(undefined, PRO_PASS_SKU)).ok, true);
  assert.deepEqual(play.requested, []);
  assert.deepEqual(play.consumed, []);
  assert.equal(store.snapshot().plan, 'pass');
});

test('通行证有效时可以升级买断；取消后通行证照常可用', async () => {
  const { store, play } = setup();
  play.owned = [pass(START - DAY)];
  await store.init();
  assert.equal((await store.buy(undefined, PRO_PASS_SKU)).ok, true);
  assert.deepEqual(play.requested, [], '有效期内不重复买通行证');
  await store.buy();
  assert.deepEqual(play.requested, [PRO_SKU]);
  await store.refresh();
  assert.equal(store.snapshot().phase, 'purchasing', '查到通行证不能打断正在进行的结账');
  play.fail('E_USER_CANCELLED');
  assert.equal(store.snapshot().phase, 'cancelled');
  assert.equal(store.snapshot().plan, 'pass');

  await store.buy();
  play.complete(lifetime);
  await settle();
  assert.equal(store.snapshot().plan, 'lifetime');
  assert.equal(store.snapshot().phase, 'purchased');
});

test('老买断用户不受影响：通行证到期也不会锁住买断', async () => {
  const { store, play, clock } = setup({
    [PRO_ENTITLEMENT_STORAGE_KEY]: serializeProEntitlement({ purchased: true }),
    [PRO_PASS_STORAGE_KEY]: serializeProPass(START),
  });
  play.owned = [lifetime, pass(START)];
  clock.now = START + 60 * DAY;
  await store.init();
  assert.equal(store.snapshot().plan, 'lifetime');
  assert.equal(store.getAccess(), 'unlocked');
  await store.buy(undefined, PRO_PASS_SKU);
  assert.deepEqual(play.requested, []);
});

test('通行证待付款时不解锁；有通行证时买断待付款也不丢状态', async () => {
  const { store, play } = setup();
  play.owned = [{ ...pass(START), isPurchased: false, isPending: true }];
  await store.init();
  assert.equal(store.getAccess(), 'locked');
  assert.equal(store.snapshot().pendingPurchase, true);

  const both = setup();
  both.play.owned = [pass(START), { ...lifetime, isPurchased: false, isPending: true }];
  await both.store.init();
  assert.equal(both.store.snapshot().plan, 'pass');
  assert.equal(both.store.snapshot().pendingPurchase, true);
  assert.equal((await both.store.buy()).ok, false, '待付款期间不能再买一次');
});

test('通行证还没上架时只有买断，且不能发起通行证购买', async () => {
  const play = new FakePlay();
  play.passListed = false;
  const { store } = setup({}, play);
  await store.init();
  assert.equal(store.snapshot().productPrice, '$9.99');
  assert.equal(store.snapshot().passPrice, null);
  assert.equal(store.snapshot().planComparison, null);
  assert.equal((await store.buy(undefined, PRO_PASS_SKU)).ok, false);
  assert.deepEqual(play.requested, []);
});

/* ---------- 到期后的弯管器 ---------- */

const ideal = standardProfiles().find((item) => item.conduitSize === '3/4"' && item.conduitType === 'EMT')!;
const mine: BenderProfile = { ...ideal, id: 'custom|My 3/4', name: 'My 3/4', source: 'calibrated', takeUp: 6.25, bendRadius: 5 };

test('通行证期间存的弯管器到期后锁住：换回同管径标准值，再解锁后自动换回来', async () => {
  const storage = memory();
  const store = createBenderProfileStore(storage);
  await store.setPassMode('active');
  store.upsert(mine);
  store.setActive(mine.id);

  const ended = await store.setPassMode('expired');
  assert.equal(ended?.switchedOff?.profile.id, mine.id);
  assert.equal(ended?.switchedOff?.standard.id, ideal.id);
  assert.equal(store.getState()?.activeId, ideal.id);
  store.setActive(mine.id);
  assert.equal(store.getState()?.activeId, ideal.id, '锁住的档案选不中');

  // 提示还没点掉应用就被关了：下次打开要再说一遍，内容不变。
  const relaunched = createBenderProfileStore(storage);
  const again = await relaunched.setPassMode('expired');
  assert.equal(again?.switchedOff?.profile.id, mine.id);
  assert.equal(again?.switchedOff?.standard.id, ideal.id);
  relaunched.acknowledgePassNotice();
  assert.equal(await relaunched.setPassMode('expired'), null, '点掉以后不再提示');
  assert.equal(await createBenderProfileStore(storage).setPassMode('expired'), null, '重启也不再提示');

  // 重启后仍锁着，数据没丢。
  const saved = parseProfileState(storage.data.get(PROFILE_STORAGE_KEY)!)!;
  assert.equal(saved.userProfiles.length, 1);
  assert.equal(isPassLocked(saved, saved.userProfiles[0]), true);

  const reopened = createBenderProfileStore(storage);
  const back = await reopened.setPassMode('off');
  assert.equal(back?.switchedBack?.id, mine.id);
  assert.equal(reopened.getState()?.activeId, mine.id);
});

test('到期后用户自己换过弯管器，再解锁时不替他改回去', async () => {
  const store = createBenderProfileStore(memory());
  await store.setPassMode('active');
  store.upsert(mine);
  store.setActive(mine.id);
  await store.setPassMode('expired');
  const other = standardProfiles().find((item) => item.id !== ideal.id)!;
  store.setActive(other.id);
  assert.equal((await store.setPassMode('active'))?.switchedBack, null);
  assert.equal(store.getState()?.activeId, other.id);
});

test('本来就免费可用的旧档案不会因为通行证到期被收走，买断期间存的也不会', async () => {
  const legacy = specToProfile({ brand: 'Custom', model: 'custom', conduit: 'Old', centerlineRadius: 4, takeUp: 5, customName: 'Old' }, { id: 'custom|Old' });
  const store = createBenderProfileStore(memory());
  await store.load();
  store.upsert(legacy);
  await store.setPassMode('active');
  store.upsert({ ...legacy, takeUp: 5.5 });
  store.setActive(legacy.id);
  const ended = await store.setPassMode('expired');
  assert.equal(ended?.switchedOff, null);
  assert.equal(store.getState()?.activeId, legacy.id);

  const owner = createBenderProfileStore(memory());
  await owner.load();
  owner.upsert(mine);
  assert.equal('proPass' in owner.getState()!.userProfiles[0], false);
});
