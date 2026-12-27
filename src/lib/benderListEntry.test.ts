import assert from 'node:assert/strict';
import { test } from 'node:test';

import { specKey } from '../calculators/geometry/benderSpecs.ts';
import { searchPresetSpecs } from '../components/benderQuickSheetHelpers.ts';
import { translate } from '../i18n/dictionaries.ts';
import {
  benderListPaywallParams,
  consumeBenderListReopen,
  requestBenderListReopen,
  resolveCustomBenderEntry,
  shouldReturnToBenderList,
} from './benderListEntry.ts';
import { profileToSpec, standardProfiles } from './profile.ts';
import { normalizeProSource, resolveProEntryPoint, sceneForIntent } from './proFlow.ts';

test('平时和搜得到时显示固定行，搜不到时换成空结果里的入口', () => {
  const at = (hasSearch: boolean, resultCount: number) =>
    resolveCustomBenderEntry({ access: 'locked', hasSearch, resultCount }).entryPoint;
  assert.equal(at(false, 3), 'bender_list');
  assert.equal(at(false, 0), 'bender_list');
  assert.equal(at(true, 2), 'bender_list');
  assert.equal(at(true, 0), 'bender_search_empty');
  assert.equal(at(true, searchPresetSpecs('no such bender').length), 'bender_search_empty');
});

test('未购用户看到 Pro 并进付费页；已购用户不见 Pro，直接进添加页', () => {
  for (const [hasSearch, resultCount] of [[false, 3], [true, 0]] as const) {
    const locked = resolveCustomBenderEntry({ access: 'locked', hasSearch, resultCount });
    assert.equal(locked.target, 'paywall');
    assert.match(translate('en', locked.labelKey), /\(Pro\)$/);
    assert.match(translate('es', locked.labelKey), /\(Pro\)$/);
    const unlocked = resolveCustomBenderEntry({ access: 'unlocked', hasSearch, resultCount });
    assert.equal(unlocked.target, 'form');
    assert.doesNotMatch(translate('en', unlocked.labelKey), /Pro/);
    assert.doesNotMatch(translate('es', unlocked.labelKey), /Pro/);
  }
  assert.equal(translate('es', 'benderSheet.addOwnPro'), '¿No ves tu dobladora? Agrega la tuya (Pro)');
});

test('从列表进付费页：trigger_source 和 scene 沿用旧值，entry_point 区分位置', () => {
  for (const entryPoint of ['bender_list', 'bender_search_empty'] as const) {
    const params = benderListPaywallParams(entryPoint, 'settings');
    assert.equal(normalizeProSource(params.triggerSource), 'bender_picker');
    assert.equal(sceneForIntent(params.intent), 'calibration');
    assert.equal(resolveProEntryPoint(params.entryPoint, params.triggerSource), entryPoint);
    assert.equal(params.returnToBenderList, 'settings');
  }
});

test('未购买就返回才回到列表；买成、跳转或不是从列表来的都不会', () => {
  const back = { surface: 'workbench', access: 'locked', actionType: 'GO_BACK' } as const;
  assert.equal(shouldReturnToBenderList(back), true);
  assert.equal(shouldReturnToBenderList({ ...back, actionType: 'POP', surface: 'settings' }), true);
  assert.equal(shouldReturnToBenderList({ ...back, access: 'unlocked' }), false);
  assert.equal(shouldReturnToBenderList({ ...back, actionType: 'REPLACE' }), false);
  assert.equal(shouldReturnToBenderList({ ...back, surface: undefined }), false);
});

test('重新打开列表只生效一次，且只在原来打开它的页面', () => {
  assert.equal(consumeBenderListReopen('workbench'), false);
  requestBenderListReopen('settings');
  assert.equal(consumeBenderListReopen('workbench'), false);
  assert.equal(consumeBenderListReopen('settings'), true);
  assert.equal(consumeBenderListReopen('settings'), false);
});

test('没换弯管器时列表的重置依据不变，搜索词、管材和尺寸才不会被弹回', () => {
  const first = standardProfiles().map(profileToSpec);
  const second = standardProfiles().map(profileToSpec);
  first.forEach((spec, index) => {
    // 对象每次都是新的，所以重置只能看 specKey。
    assert.notEqual(spec, second[index]);
    assert.equal(specKey(spec), specKey(second[index]));
  });
  assert.equal(new Set(first.map(specKey)).size, first.length);
});
