import assert from 'node:assert/strict';
import { test } from 'node:test';

import { StackActions, StackRouter } from '@react-navigation/routers';

import { swapBendRouteInPlace, withInPlaceBendSwap } from './bendRouteSwap.ts';

const routeNames = ['CalcHome', 'Offset', 'Stub', 'Kicked90', 'Bender', 'Paywall'];
const options = { routeNames, routeParamList: {}, routeGetIdList: {} };

function createState(names: string[]) {
  return {
    type: 'stack' as const,
    key: 'stack-1',
    stale: false as const,
    index: names.length - 1,
    routeNames,
    preloadedRoutes: [],
    routes: names.map((name, i) => ({ key: `${name}-${i}`, name })),
  };
}

function createRouter() {
  const original = StackRouter({});
  return { ...original, ...withInPlaceBendSwap(original) };
}

test('弯形之间切换：沿用原页面 key，只换名字和参数', () => {
  const state = createState(['Offset']);
  const next = createRouter().getStateForAction(
    state,
    { ...StackActions.replace('Stub'), source: 'Offset-0', target: 'stack-1' },
    options,
  );
  assert.ok(next);
  assert.equal(next.index, 0);
  assert.deepEqual(next.routes, [{ key: 'Offset-0', name: 'Stub' }]);
  assert.equal(next.stale, false);
});

test('就地换页不带走上一页的参数，也不影响下面的页面', () => {
  const state = createState(['Stub', 'Offset']);
  (state.routes[1] as { params?: object }).params = { backfill: { heightText: '6"' } };
  const next = swapBendRouteInPlace(state, {
    ...StackActions.replace('Kicked90', { backfill: undefined }),
    source: 'Offset-1',
  });
  assert.deepEqual(next?.routes, [
    { key: 'Stub-0', name: 'Stub' },
    { key: 'Offset-1', name: 'Kicked90', params: { backfill: undefined } },
  ]);
  assert.deepEqual(state.routes[1]?.name, 'Offset', '不能改动传入的 state');
});

test('付费页替换成弯形页、弯形页替换成别的页：仍走原规则（换新 key）', () => {
  const router = createRouter();
  const fromPaywall = router.getStateForAction(
    createState(['Offset', 'Paywall']),
    { ...StackActions.replace('Offset'), source: 'Paywall-1', target: 'stack-1' },
    options,
  );
  assert.equal(fromPaywall?.routes[1]?.name, 'Offset');
  assert.notEqual(fromPaywall?.routes[1]?.key, 'Paywall-1');

  const toBender = router.getStateForAction(
    createState(['Offset']),
    { ...StackActions.replace('Bender'), source: 'Offset-0', target: 'stack-1' },
    options,
  );
  assert.equal(toBender?.routes[0]?.name, 'Bender');
  assert.notEqual(toBender?.routes[0]?.key, 'Offset-0');
});

test('发起页不在栈顶、目标是别的导航栈、navigate 动作：都不就地换页', () => {
  const state = createState(['Offset', 'Stub']);
  assert.equal(
    swapBendRouteInPlace(state, { ...StackActions.replace('Kicked90'), source: 'Offset-0' }),
    null,
  );
  assert.equal(
    swapBendRouteInPlace(state, { ...StackActions.replace('Kicked90'), target: 'other-stack' }),
    null,
  );
  assert.equal(
    swapBendRouteInPlace(state, { type: 'NAVIGATE', payload: { name: 'Kicked90' } }),
    null,
  );
});
