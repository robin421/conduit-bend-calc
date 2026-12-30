import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createProHintGate, isNewProSession, LEGACY_FIRST_RUN_KEY, PRO_HINT_STORAGE_KEY } from './firstRunPaywall.ts';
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

test('评分尝试后本次不展示；下次新计算才可展示且只消费一次', async () => {
  const storage = memory();
  const gate = createProHintGate(storage);
  assert.equal(gate.isVisible('a', true), false);
  await gate.initialize();
  gate.noteCalculation('a');
  assert.equal(gate.isVisible('a', true), false);
  gate.noteReviewAttempt();
  gate.noteCalculation('b');
  assert.equal(gate.isVisible('b', true), false);
  gate.beginSession();
  assert.equal(gate.isVisible('b', true), false);
  gate.noteCalculation('c');
  assert.equal(gate.isVisible('c', false), false);
  assert.equal(gate.isVisible('c', true), true);
  assert.equal(gate.isVisible('b', true), false);
  gate.markVisible('c');
  assert.equal(gate.isVisible('c', true), true);
  await gate.flush();
  assert.equal(storage.data.get(PRO_HINT_STORAGE_KEY), 'seen');
  gate.dismiss();
  assert.equal(gate.isVisible('c', true), false);
  gate.noteCalculation('d');
  assert.equal(gate.isVisible('d', true), false);
  const restart = createProHintGate(storage);
  await restart.initialize();
  restart.noteCalculation('e');
  assert.equal(restart.isVisible('e', true), false);
});

test('旧评分请求迁移到可回访，旧自动付费标记不能代替评分记录', async () => {
  const storage = memory({
    [REVIEW_STORAGE_KEY]: JSON.stringify({ firstSeenAt: 1, successfulCalcCount: 4, lastRequestedAt: 123 }),
    [LEGACY_FIRST_RUN_KEY]: 'seen',
  });
  const gate = createProHintGate(storage);
  await gate.initialize();
  assert.equal(gate.isVisible('new', true), false);
  gate.noteCalculation('new');
  assert.equal(gate.isVisible('new', true), true);
  const oldOnly = createProHintGate(memory({ [LEGACY_FIRST_RUN_KEY]: 'seen' }));
  await oldOnly.initialize();
  oldOnly.beginSession();
  oldOnly.noteCalculation('new');
  assert.equal(oldOnly.isVisible('new', true), false);
});

test('未显示不消费；手动付费、后台切换取消当前候选', async () => {
  const storage = memory();
  const gate = createProHintGate(storage);
  await gate.initialize();
  gate.noteReviewAttempt();
  gate.beginSession();
  gate.noteCalculation('a');
  assert.equal(gate.isVisible('a', false), false);
  await gate.flush();
  assert.equal(storage.data.get(PRO_HINT_STORAGE_KEY), 'eligible');
  gate.notePaywallOpened();
  assert.equal(gate.isVisible('a', true), false);
  gate.noteCalculation('b');
  assert.equal(gate.isVisible('b', true), false);
  gate.beginSession();
  gate.noteCalculation('c');
  assert.equal(gate.isVisible('c', true), true);
  gate.beginSession();
  assert.equal(gate.isVisible('c', true), false);
});

test('存储读取失败时不展示、不写入', async () => {
  let writes = 0;
  const gate = createProHintGate({
    getItem: async () => { throw new Error('storage unavailable'); },
    setItem: async () => { writes++; },
  });
  await gate.initialize();
  gate.noteReviewAttempt();
  gate.beginSession();
  gate.noteCalculation('a');
  assert.equal(gate.isVisible('a', true), false);
  assert.equal(writes, 0);
});

test('跨会话时取消尚未执行的评分请求', async () => {
  const storage = memory();
  let resolveAvailable!: (value: boolean) => void;
  let calls = 0;
  const available = new Promise<boolean>((resolve) => { resolveAvailable = resolve; });
  const coordinator = createReviewCoordinator(storage, {
    isAvailable: () => available,
    request: async () => { calls++; },
  });
  await coordinator.noteCalculation('a');
  await coordinator.noteCalculation('b');
  const pending = coordinator.requestWhenIdle(() => true);
  await new Promise<void>((resolve) => setImmediate(resolve));
  coordinator.beginSession();
  resolveAvailable(true);
  assert.equal(await pending, 'blocked');
  assert.equal(calls, 0);
  await coordinator.noteCalculation('a');
  assert.equal(await coordinator.requestWhenIdle(() => true), 'attempted');
  assert.equal(calls, 1);
});

test('弹层阻挡时不消耗提示，显示后本次不能再请求评分，重新打开也不重复介绍', async () => {
  const storage = memory({ [PRO_HINT_STORAGE_KEY]: 'eligible' });
  const gate = createProHintGate(storage);
  await gate.initialize();
  gate.setBlocked(true);
  gate.noteCalculation('offset');
  gate.markVisible('offset');
  assert.equal(gate.isVisible('offset', true), false);
  gate.setBlocked(false);
  assert.equal(gate.isVisible('offset', true), true);
  gate.markVisible('offset');
  gate.dismiss();
  assert.equal(gate.canReview(), false);
  gate.beginSession();
  assert.equal(gate.canReview(), true);
  gate.noteCalculation('another');
  assert.equal(gate.isVisible('another', true), false);
});

test('旧用户的下一次评分尝试先于当次介绍', async () => {
  const gate = createProHintGate(memory({ [PRO_HINT_STORAGE_KEY]: 'eligible' }));
  await gate.initialize();
  gate.noteCalculation('a');
  gate.noteReviewAttempt();
  gate.noteCalculation('b');
  assert.equal(gate.isVisible('b', true), false);
  gate.beginSession();
  gate.noteCalculation('c');
  assert.equal(gate.isVisible('c', true), true);
});

test('短暂返回及整 30 分钟仍在同次会话，超过后开启新会话', () => {
  assert.equal(isNewProSession(60_000), false);
  assert.equal(isNewProSession(1_800_000), false);
  assert.equal(isNewProSession(1_800_001), true);
});

test('离开已展示的结果不再重现介绍，旧页面清理不影响新结果', async () => {
  const gate = createProHintGate(memory({ [PRO_HINT_STORAGE_KEY]: 'eligible' }));
  await gate.initialize();
  gate.noteCalculation('a');
  gate.noteCalculation('b');
  gate.leaveResult('a');
  assert.equal(gate.isVisible('b', true), true);
  gate.markVisible('b');
  gate.leaveResult('b');
  assert.equal(gate.isVisible('b', true), false);
});

test('评分服务不可用时本次不重试，重启后新计算才介绍，不伪造评分请求记录', async () => {
  const storage = memory();
  let checks = 0;
  const review = createReviewCoordinator(storage, {
    isAvailable: async () => { checks++; return false; },
    request: async () => assert.fail('未提供评分服务'),
  });
  const gate = createProHintGate(storage);
  await gate.initialize();
  await review.noteCalculation('a');
  await review.noteCalculation('b');
  assert.equal(await review.requestWhenIdle(() => true), 'unavailable');
  gate.noteReviewAttempt();
  await gate.flush();
  assert.equal(await review.requestWhenIdle(() => true), 'ineligible');
  assert.equal(checks, 1);
  assert.equal(JSON.parse(storage.data.get(REVIEW_STORAGE_KEY)!).lastRequestedAt, null);
  gate.noteCalculation('c');
  assert.equal(gate.isVisible('c', true), false);
  const next = createProHintGate(storage);
  await next.initialize();
  assert.equal(next.isVisible('c', true), false);
  next.noteCalculation('d');
  assert.equal(next.isVisible('d', true), true);
});
