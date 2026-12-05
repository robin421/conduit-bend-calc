import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  BEND_WORKBENCH_ROUTES,
  DEFAULT_BEND_ROUTE,
  LAST_BEND_STORAGE_KEY,
  isBendWorkbenchRoute,
  loadLastBendRoute,
  parseLastBendRoute,
  resetLastBendRouteCache,
  saveLastBendRoute,
  type SimpleStorage,
} from './lastBendStore.ts';

function memoryStorage(seed: Record<string, string> = {}): SimpleStorage & {
  data: Record<string, string>;
} {
  const data = { ...seed };
  return {
    data,
    async getItem(key) {
      return key in data ? data[key] : null;
    },
    async setItem(key, value) {
      data[key] = value;
    },
  };
}

test('parseLastBendRoute: 合法弯形原样返回，非法值回退 Offset', () => {
  for (const route of BEND_WORKBENCH_ROUTES) {
    assert.equal(isBendWorkbenchRoute(route), true);
    assert.equal(parseLastBendRoute(route), route);
  }
  assert.equal(parseLastBendRoute(null), DEFAULT_BEND_ROUTE);
  assert.equal(parseLastBendRoute(''), DEFAULT_BEND_ROUTE);
  assert.equal(parseLastBendRoute('CalcHome'), DEFAULT_BEND_ROUTE);
  assert.equal(parseLastBendRoute('Unknown'), DEFAULT_BEND_ROUTE);
});

test('loadLastBendRoute & saveLastBendRoute: 读写持久化与异常降级', async () => {
  resetLastBendRouteCache();
  const storage = memoryStorage({ [LAST_BEND_STORAGE_KEY]: 'ThreePointSaddle' });
  const loaded = await loadLastBendRoute(storage);
  assert.equal(loaded, 'ThreePointSaddle');

  saveLastBendRoute('Stub', storage);
  assert.equal(storage.data[LAST_BEND_STORAGE_KEY], 'Stub');

  resetLastBendRouteCache();
  const broken: SimpleStorage = {
    async getItem() {
      throw new Error('disk');
    },
    async setItem() {
      throw new Error('disk');
    },
  };
  assert.equal(await loadLastBendRoute(broken), DEFAULT_BEND_ROUTE);
});
