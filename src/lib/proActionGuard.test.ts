import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createProActionGuard, paywallActionError } from './proActionGuard.ts';

test('悬挂购买请求不阻塞状态查询或解锁后的继续操作', () => {
  const guard = createProActionGuard();
  assert.equal(guard.begin('buy'), true);
  assert.equal(guard.begin('buy'), false);
  assert.equal(guard.begin('restore'), false);
  assert.equal(guard.begin('retry'), true);
  guard.end('retry');
  assert.equal(guard.begin('continue'), true);
  guard.end('buy');
  assert.deepEqual([...guard.snapshot()], ['continue'], '旧购买的 finally 不清除当前继续动作');
  guard.end('continue');
  assert.equal(guard.begin('continue'), false, '同一成功页只执行一次');
});

test('继续任务失败允许明确重试，不放开重复支付', () => {
  const guard = createProActionGuard();
  guard.begin('continue');
  assert.equal(guard.begin('buy'), false);
  guard.end('continue', true);
  assert.equal(guard.begin('continue'), true);
});

test('恢复提示仅在发起页显示，退出、重新进入或重试不会继承之前的错误', () => {
  const state = { lastError: 'not found', phase: 'idle' as const, pendingPurchase: false };
  assert.equal(paywallActionError(state, 'restore', 'not found'), 'not found');
  assert.equal(paywallActionError(state, null, null), null);
  assert.equal(paywallActionError({ ...state, phase: 'error' }, null, null), null);
  assert.equal(paywallActionError(state, 'retry', null), null);
  assert.equal(paywallActionError({ ...state, phase: 'restored' }, 'restore', 'not found'), null);
});

test('当前支付失败和继续操作失败仍可见，验证中的交易保留跨页提示', () => {
  const state = { lastError: 'verify', phase: 'error' as const, pendingPurchase: false };
  assert.equal(paywallActionError(state, 'buy', null), 'verify');
  assert.equal(paywallActionError({ ...state, pendingPurchase: true }, null, null), 'verify');
  assert.equal(paywallActionError({ ...state, phase: 'pending' }, null, 'stale'), 'verify');
  assert.equal(paywallActionError({ ...state, phase: 'purchased' }, 'continue', 'retry'), 'retry');
});
