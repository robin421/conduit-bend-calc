import assert from 'node:assert/strict';
import { test } from 'node:test';

import { runStartupTasks } from './startupGate.ts';

test('全部读完才放行', async () => {
  const done: string[] = [];
  const outcome = await runStartupTasks([
    async () => { done.push('lang'); },
    async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      done.push('unit');
    },
  ]);
  assert.equal(outcome, 'settled');
  assert.deepEqual(done, ['lang', 'unit']);
});

test('有任务失败（包括同步抛错）也照常放行', async () => {
  const outcome = await runStartupTasks([
    () => { throw new Error('sync'); },
    () => Promise.reject(new Error('async')),
    async () => 'ok',
  ]);
  assert.equal(outcome, 'settled');
});

test('某项一直不返回：到时限就放行，不会卡在启动图', async () => {
  const outcome = await runStartupTasks([() => new Promise(() => undefined)], 15);
  assert.equal(outcome, 'timeout');
});
