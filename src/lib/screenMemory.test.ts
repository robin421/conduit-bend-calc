import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { HistoryStorage } from './historyStore.ts';
import {
  createScreenMemoryRestoreGuard,
  createScreenMemoryStore,
  parseScreenMemory,
  reconcileScreenMemoryUnit,
  reusableObstacleHeight,
  SCREEN_MEMORY_KEY_PREFIX,
  screenMemoryStorageKey,
  serializeScreenMemory,
  settleRestoredMemory,
} from './screenMemory.ts';

function createMemoryStorage(): HistoryStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => Promise.resolve(data.get(key) ?? null),
    setItem: (key: string, value: string) => {
      data.set(key, value);
      return Promise.resolve();
    },
    removeItem: (key: string) => {
      data.delete(key);
      return Promise.resolve();
    },
  };
}

const initial = { heightText: '', angle: 30 };

test('screenMemoryStorageKey: 使用统一前缀', () => {
  assert.equal(screenMemoryStorageKey('offset'), '@cbc:screen:offset');
  assert.equal(SCREEN_MEMORY_KEY_PREFIX, '@cbc:screen:');
});

test('parseScreenMemory: 空值/损坏数据回退初始值', () => {
  assert.deepEqual(parseScreenMemory(null, initial), initial);
  assert.deepEqual(parseScreenMemory('not json', initial), initial);
  assert.deepEqual(parseScreenMemory('[]', initial), initial);
  assert.deepEqual(parseScreenMemory('42', initial), initial);
});

test('parseScreenMemory: 合法对象与初始值合并', () => {
  assert.deepEqual(
    parseScreenMemory('{"heightText":"6\\""}', initial),
    { heightText: '6"', angle: 30 },
  );
  assert.deepEqual(
    parseScreenMemory(serializeScreenMemory({ heightText: '9"', angle: 45 }), initial),
    { heightText: '9"', angle: 45 },
  );
});

test('store: load/save/clear 往返', async () => {
  const storage = createMemoryStorage();
  const store = createScreenMemoryStore(storage);

  assert.deepEqual(await store.load('offset', initial), initial);

  await store.save('offset', { heightText: '6"', angle: 45 });
  assert.equal(
    storage.data.get('@cbc:screen:offset'),
    '{"heightText":"6\\"","angle":45}',
  );
  assert.deepEqual(await store.load('offset', initial), { heightText: '6"', angle: 45 });

  await store.clear('offset');
  assert.deepEqual(await store.load('offset', initial), initial);
  assert.equal(storage.data.has('@cbc:screen:offset'), false);
});

test('useScreenMemory: 恢复完成前调用 setter，迟到的恢复值不生效（当前状态优先）', () => {
  const guard = createScreenMemoryRestoreGuard();
  let state = { ...initial };
  const setMemory = (next: typeof initial) => {
    guard.markModified();
    state = next;
  };

  // 用户在异步恢复完成前回填/输入
  setMemory({ heightText: '5"', angle: 45 });
  // 迟到的恢复结果返回，不得覆盖当前状态
  settleRestoredMemory(guard, { heightText: '9"', angle: 22.5 }, (value) => {
    state = value;
  });

  assert.deepEqual(state, { heightText: '5"', angle: 45 });
  assert.equal(guard.isLoaded(), true);
});

test('useScreenMemory: 恢复完成前未调用 setter，恢复值生效', () => {
  const guard = createScreenMemoryRestoreGuard();
  let state = { ...initial };

  settleRestoredMemory(guard, { heightText: '9"', angle: 22.5 }, (value) => {
    state = value;
  });

  assert.deepEqual(state, { heightText: '9"', angle: 22.5 });
  assert.equal(guard.isLoaded(), true);
});

test('useScreenMemory: key 变化重置守卫，恢复值再次生效', () => {
  const guard = createScreenMemoryRestoreGuard();
  let state = { ...initial };
  const setMemory = (next: typeof initial) => {
    guard.markModified();
    state = next;
  };

  setMemory({ heightText: '5"', angle: 45 });
  settleRestoredMemory(guard, { heightText: '9"', angle: 22.5 }, (value) => {
    state = value;
  });
  assert.deepEqual(state, { heightText: '5"', angle: 45 });

  guard.reset();
  settleRestoredMemory(guard, { heightText: '12"', angle: 60 }, (value) => {
    state = value;
  });
  assert.deepEqual(state, { heightText: '12"', angle: 60 });
});

test('store: 屏幕键互相隔离', async () => {
  const storage = createMemoryStorage();
  const store = createScreenMemoryStore(storage);
  await store.save('offset', { heightText: '6"', angle: 45 });
  await store.save('stub', { heightText: '12"' });
  assert.deepEqual(await store.load('offset', initial), { heightText: '6"', angle: 45 });
  assert.deepEqual(await store.load('stub', { heightText: '' }), { heightText: '12"' });
});

test('reconcileScreenMemoryUnit: 切换单位物理换算，回填匹配单位时不二次换算', () => {
  const toMetric = reconcileScreenMemoryUnit(
    { heightText: '6"', obstacleDistanceText: '', inputUnit: 'fractional' as const },
    'metric',
    ['heightText', 'obstacleDistanceText'],
  );
  assert.equal(toMetric.heightText, '152');
  assert.equal(toMetric.obstacleDistanceText, '');
  assert.equal(toMetric.inputUnit, 'metric');

  // 已是目标单位时（例如历史回填），保持原样
  const backfillSame = reconcileScreenMemoryUnit(
    { heightText: '150', inputUnit: 'metric' as const },
    'metric',
    ['heightText'],
  );
  assert.equal(backfillSame.heightText, '150');

  // 旧存储无 inputUnit 时，带引号的英制文本切到 metric 仍可安全换算
  const legacyImperial = reconcileScreenMemoryUnit(
    { heightText: '6"' } as { heightText: string; inputUnit?: 'fractional' | 'decimal' | 'metric' },
    'metric',
    ['heightText'],
  );
  assert.equal(legacyImperial.heightText, '152');
  assert.equal(legacyImperial.inputUnit, 'metric');
});

test('peek: 没读过存储时返回 null，预加载后同步给出上次的输入', async () => {
  const storage = createMemoryStorage();
  storage.data.set('@cbc:screen:offset', '{"heightText":"8\\"","angle":45}');
  storage.data.set('other:key', 'x');
  const store = createScreenMemoryStore(storage);
  const requested: string[][] = [];
  const bulk = {
    getAllKeys: async () => [...storage.data.keys()],
    multiGet: async (keys: string[]) => {
      requested.push(keys);
      return keys.map((key) => [key, storage.data.get(key) ?? null] as const);
    },
  };

  assert.equal(store.peek('offset', initial), null);
  await store.preload(bulk);
  assert.deepEqual(requested, [['@cbc:screen:offset']], '只读本应用的屏幕记忆');
  assert.deepEqual(store.peek('offset', initial), { heightText: '8"', angle: 45 });
  assert.deepEqual(store.peek('stub', initial), initial, '没有记录的屏幕直接用默认值');
});

test('peek: 保存、清除后立即反映最新值，迟到的读取不会盖回旧值', async () => {
  const storage = createMemoryStorage();
  storage.data.set('@cbc:screen:offset', '{"heightText":"old"}');
  const store = createScreenMemoryStore(storage);

  const slowRead = store.preload({
    getAllKeys: async () => ['@cbc:screen:offset'],
    multiGet: async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return [['@cbc:screen:offset', '{"heightText":"old"}']];
    },
  });
  await store.save('offset', { heightText: 'new', angle: 30 });
  await slowRead;
  assert.equal(store.peek('offset', initial)?.heightText, 'new');

  await store.clear('offset');
  assert.deepEqual(store.peek('offset', initial), initial);
});

test('preload: 存储读失败时保持未知，页面会退回异步恢复', async () => {
  const store = createScreenMemoryStore(createMemoryStorage());
  await assert.rejects(
    store.preload({
      getAllKeys: async () => { throw new Error('disk'); },
      multiGet: async () => [],
    }),
  );
  assert.equal(store.peek('offset', initial), null);
});

test('上次高度按钮：本页刚改过高度时不闪现，换到别的弯形才显示', () => {
  // 本页刚把 4 改成 5，共享值还停在 4：不能闪出“上次 4”。
  assert.equal(reusableObstacleHeight(4, 5, true), null);
  // 单位换算的舍入误差同理。
  assert.equal(reusableObstacleHeight(3.937, 3.94, true), null);
  // 别的弯形留下的高度，与本页不同才值得显示。
  assert.equal(reusableObstacleHeight(4, 6, false), 4);
  assert.equal(reusableObstacleHeight(4, 4, false), null);
  // 本页清空了输入：允许一键填回。
  assert.equal(reusableObstacleHeight(4, null, true), 4);
  assert.equal(reusableObstacleHeight(null, 6, false), null);
});
