import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  createFirstRunPaywallGate,
  FIRST_RUN_PAYWALL_STORAGE_KEY,
  REVIEW_QUIET_AFTER_PAYWALL_MS,
  type FirstRunPaywallInput,
} from './firstRunPaywall.ts';
import { HISTORY_STORAGE_KEY } from './historyStore.ts';
import { REVIEW_STORAGE_KEY } from './inAppReviewStore.ts';
import { createReviewCoordinator } from './reviewCoordinator.ts';

function memory(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => { data.set(key, value); },
    removeItem: async (key: string) => { data.delete(key); },
  };
}

const RESULT = 'offset|6|30||klein|fractional';
const ready: FirstRunPaywallInput = {
  access: 'locked',
  pendingPurchase: false,
  hasStorePrice: true,
  reviewAttempted: false,
  historySignatures: [RESULT],
  canOpen: true,
};

async function newInstall() {
  const storage = memory();
  const gate = createFirstRunPaywallGate(storage);
  await gate.initialize();
  gate.noteValidResult(RESULT);
  return { gate, storage };
}

test('新用户算出第一个有效结果后切换标签才弹，且每次安装只弹一次', async () => {
  const storage = memory();
  const gate = createFirstRunPaywallGate(storage);
  assert.equal(gate.decide(ready), 'review', '没读完存储前不弹');
  await gate.initialize();
  assert.equal(gate.decide(ready), 'review', '历史里有记录但本次启动没算出有效结果');
  gate.noteValidResult(RESULT);
  assert.equal(gate.decide(ready), 'paywall');
  gate.markSeen();
  assert.equal(gate.decide(ready), 'review');
  assert.equal(storage.data.get(FIRST_RUN_PAYWALL_STORAGE_KEY), 'seen');

  const nextLaunch = createFirstRunPaywallGate(storage);
  await nextLaunch.initialize();
  nextLaunch.noteValidResult(RESULT);
  assert.equal(nextLaunch.decide(ready), 'review');
});

test('首次启动没弹成的新用户，下次启动仍有一次机会', async () => {
  const { storage } = await newInstall();
  storage.data.set(REVIEW_STORAGE_KEY, '{"firstSeenAt":1}');
  storage.data.set(HISTORY_STORAGE_KEY, '[]');
  const nextLaunch = createFirstRunPaywallGate(storage);
  await nextLaunch.initialize();
  assert.equal(nextLaunch.decide(ready), 'review');
  nextLaunch.noteValidResult(RESULT);
  assert.equal(nextLaunch.decide(ready), 'paywall');
});

test('老用户升级上来不弹：留有评分记录或历史记录都算老用户', async () => {
  for (const key of [REVIEW_STORAGE_KEY, HISTORY_STORAGE_KEY]) {
    const storage = memory({ [key]: '{}' });
    const gate = createFirstRunPaywallGate(storage);
    await gate.initialize();
    gate.noteValidResult(RESULT);
    assert.equal(gate.decide(ready), 'review');
    assert.equal(storage.data.get(FIRST_RUN_PAYWALL_STORAGE_KEY), 'seen');
  }
});

test('存储读不出来时不打扰用户，也不写入结论', async () => {
  let writes = 0;
  const gate = createFirstRunPaywallGate({
    getItem: async () => { throw new Error('disk'); },
    setItem: async () => { writes++; },
  });
  await gate.initialize();
  gate.noteValidResult(RESULT);
  assert.equal(gate.decide(ready), 'review');
  assert.equal(writes, 0);
});

test('已购、待支付、没拿到价格、已请求过评分时不弹，交回评分流程', async () => {
  const { gate } = await newInstall();
  assert.equal(gate.decide({ ...ready, access: 'unlocked' }), 'review');
  assert.equal(gate.decide({ ...ready, pendingPurchase: true }), 'review');
  assert.equal(gate.decide({ ...ready, hasStorePrice: false }), 'review');
  assert.equal(gate.decide({ ...ready, reviewAttempted: true }), 'review');
  assert.equal(gate.decide({ ...ready, historySignatures: [] }), 'review');
});

test('轮到付费页但此刻不能打断时，评分也先让位', async () => {
  const { gate } = await newInstall();
  assert.equal(gate.decide({ ...ready, canOpen: false }), 'wait');
  assert.equal(gate.decide(ready), 'paywall');
});

test('启动读取还没结束用户就自己打开了付费页，也算看过', async () => {
  const storage = memory();
  const gate = createFirstRunPaywallGate(storage);
  const loading = gate.initialize();
  gate.markSeen();
  await loading;
  gate.noteValidResult(RESULT);
  assert.equal(gate.decide(ready), 'review');
  assert.equal(storage.data.get(FIRST_RUN_PAYWALL_STORAGE_KEY), 'seen');
});

test('只认本次启动的有效弯管结果：电气计算和不可行结果不算，切换单位不影响', async () => {
  const { gate } = await newInstall();
  gate.noteValidResult('fill|3/4|12-3');
  assert.equal(gate.latestResultIndex(['stub|9|impossible|fractional', RESULT]), 1);
  assert.equal(gate.latestResultIndex(['offset|6|30||klein|metric']), 0);
  assert.equal(gate.latestResultIndex(['stub|9|impossible|fractional']), -1);
});

test('自动付费页关闭后，既要满一分钟又要有新结果才请求评分', async () => {
  let now = 1_000_000;
  let requests = 0;
  const coordinator = createReviewCoordinator(
    memory(),
    { isAvailable: async () => true, request: async () => { requests++; } },
    { now: () => now },
  );
  await coordinator.noteCalculation('a');
  await coordinator.noteCalculation('b');
  await coordinator.holdFor(REVIEW_QUIET_AFTER_PAYWALL_MS);
  now += REVIEW_QUIET_AFTER_PAYWALL_MS;
  assert.equal(await coordinator.requestWhenIdle(() => true), 'ineligible', '没有新结果');
  await coordinator.noteCalculation('b');
  assert.equal(await coordinator.requestWhenIdle(() => true), 'ineligible', '重复结果不算新结果');

  await coordinator.holdFor(REVIEW_QUIET_AFTER_PAYWALL_MS);
  await coordinator.noteCalculation('c');
  now += REVIEW_QUIET_AFTER_PAYWALL_MS - 1;
  assert.equal(await coordinator.requestWhenIdle(() => true), 'ineligible', '还不满一分钟');
  assert.equal(coordinator.attemptedThisSession(), false);
  now += 1;
  assert.equal(await coordinator.requestWhenIdle(() => true), 'attempted');
  assert.equal(coordinator.attemptedThisSession(), true);
  assert.equal(requests, 1);
});
