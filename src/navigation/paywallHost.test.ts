import assert from 'node:assert/strict';
import { test } from 'node:test';

import { StackRouter } from '@react-navigation/routers';

import { canInterruptWithPaywall, isAboveTabs, popFinishedCalibration, routeNameUnderneath, type StateLike } from './paywallHost.ts';

const calcStack = (names: string[]): StateLike => ({
  key: 'calc-1',
  index: names.length - 1,
  routes: names.map((name) => ({ name, key: `${name}-1` })),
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

for (const { original, wizard } of [
  { original: ['Offset'], wizard: ['GuidedCalibration'] },
  { original: ['Stub'], wizard: ['GuidedCalibration', 'Calibration'] },
  { original: ['Kicked90', 'Bender'], wizard: ['GuidedCalibration'] },
]) {
  test(`从外层付费页应用校准后，退出 ${wizard.join(' → ')} 并保留 ${original.join(' → ')}`, () => {
    const names = [...original, ...wizard];
    const pop = popFinishedCalibration(phone('CalcHome', names));
    assert.ok(pop);
    const router = StackRouter({ initialRouteName: names[0] });
    const options = { routeNames: names, routeParamList: {}, routeGetIdList: {} };
    const state = {
      ...router.getInitialState(options),
      key: 'calc-1',
      index: names.length - 1,
      routes: names.map((name) => ({ name, key: `${name}-1` })),
    };
    // 模拟 React Navigation 的页面 dispatch，它会先填入发起页面的 key。
    const action = Object.assign({ source: 'Paywall-1' }, pop);
    assert.equal(action.target, state.key);
    const next = router.getStateForAction(state, action, options);
    assert.deepEqual(next?.routes, state.routes.slice(0, original.length));
    assert.equal(next?.index, original.length - 1);
  });
}

test('popFinishedCalibration：下面没有校准向导，或在网页端时，不动', () => {
  assert.equal(popFinishedCalibration(phone('Settings', ['Offset'])), null);
  assert.equal(popFinishedCalibration(phone('CalcHome', ['Offset', 'Bender'])), null);
  assert.equal(popFinishedCalibration(calcStack(['Offset', 'GuidedCalibration', 'Paywall'])), null);
});

test('自动付费页只盖在普通标签页上，不打断校准、弯管器设置和已打开的页面', () => {
  assert.equal(canInterruptWithPaywall(phone('CalcHome', ['CalcHome', 'Stub'], [])), true);
  for (const tab of ['Lookup', 'History', 'Settings']) {
    assert.equal(canInterruptWithPaywall(phone(tab, ['CalcHome', 'Offset'], [])), true);
  }
  for (const route of ['GuidedCalibration', 'Calibration', 'Bender', 'CalcHome']) {
    assert.equal(canInterruptWithPaywall(phone('CalcHome', ['CalcHome', route], [])), false);
  }
  for (const above of ['Paywall', 'GuidedCalibration', 'Feedback']) {
    assert.equal(canInterruptWithPaywall(phone('CalcHome', ['CalcHome', 'Offset'], [above])), false);
  }
});
