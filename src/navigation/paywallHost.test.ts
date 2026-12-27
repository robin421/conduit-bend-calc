import assert from 'node:assert/strict';
import { test } from 'node:test';

import { StackRouter } from '@react-navigation/routers';

import { isAboveTabs, popFinishedCalibration, routeNameUnderneath, type StateLike } from './paywallHost.ts';

const calcStack = (names: string[]): StateLike => ({
  key: 'calc-1',
  index: names.length - 1,
  routes: names.map((name) => ({ name })),
});

/** 手机端：最外层是 [标签页, 付费页]。 */
const phone = (tab: string, calcNames: string[], above: string[] = ['Paywall']): StateLike => ({
  key: 'root',
  index: above.length,
  routes: [
    {
      name: 'RootTabs',
      state: {
        index: ['CalcHome', 'Lookup', 'History', 'Settings'].indexOf(tab),
        routes: [
          { name: 'CalcHome', state: calcStack(calcNames) },
          { name: 'Lookup' },
          { name: 'History' },
          { name: 'Settings' },
        ],
      },
    },
    ...above.map((name) => ({ name })),
  ],
});

test('routeNameUnderneath：手机端找到标签页最里层，网页端就是栈里的上一页', () => {
  assert.equal(routeNameUnderneath(phone('CalcHome', ['Offset', 'Kicked90'])), 'Kicked90');
  assert.equal(routeNameUnderneath(phone('Settings', ['Offset'])), 'Settings');
  assert.equal(routeNameUnderneath(calcStack(['Offset', 'Bender', 'Paywall'])), 'Bender');
  assert.equal(routeNameUnderneath(calcStack(['Paywall'])), undefined);
});

test('isAboveTabs：只有手机端的付费页在标签页外面', () => {
  assert.equal(isAboveTabs(phone('CalcHome', ['Offset'])), true);
  assert.equal(isAboveTabs(calcStack(['Offset', 'Paywall'])), false);
});

test('popFinishedCalibration：退掉付费页下面已经做完的校准向导，直达原计算器', () => {
  const pop = popFinishedCalibration(phone('CalcHome', ['Offset', 'GuidedCalibration', 'Calibration']));
  assert.deepEqual(pop, { type: 'POP', payload: { count: 2 }, target: 'calc-1' });

  // 交给真实的栈路由执行，确认退回的是原计算器。
  const router = StackRouter({ initialRouteName: 'Offset' });
  const names = ['Offset', 'GuidedCalibration', 'Calibration'];
  const options = { routeNames: names, routeParamList: {}, routeGetIdList: {} };
  const state = {
    ...router.getInitialState(options),
    key: 'calc-1',
    index: 2,
    routes: names.map((name) => ({ name, key: `${name}-1` })),
  };
  const next = router.getStateForAction(state, pop as never, options);
  assert.deepEqual(next?.routes.map((route) => route.name), ['Offset']);
});

test('popFinishedCalibration：下面没有校准向导，或在网页端时，不动', () => {
  assert.equal(popFinishedCalibration(phone('Settings', ['Offset'])), null);
  assert.equal(popFinishedCalibration(phone('CalcHome', ['Offset', 'Bender'])), null);
  assert.equal(popFinishedCalibration(calcStack(['Offset', 'GuidedCalibration', 'Paywall'])), null);
});
