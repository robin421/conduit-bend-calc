import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BENDER_SPECS } from '../constants.ts';
import {
  conduitTypeFromSpec,
  extractTradeSize,
  filterPresetSpecs,
  formatCompactBenderLabel,
  listTradeSizesForMaterial,
} from './benderQuickSheetHelpers.ts';

test('extractTradeSize: 解析分数与复合管径', () => {
  assert.equal(extractTradeSize('1/2" EMT'), '1/2"');
  assert.equal(extractTradeSize('3/4" Rigid'), '3/4"');
  assert.equal(extractTradeSize('1-1/4" EMT'), '1-1/4"');
  assert.equal(extractTradeSize('2" EMT'), '2"');
  assert.equal(extractTradeSize('Custom shoe'), null);
});

test('listTradeSizesForMaterial & filterPresetSpecs: 按材质与管径精确过滤', () => {
  assert.deepEqual(listTradeSizesForMaterial('EMT'), [
    '1/2"',
    '3/4"',
    '1"',
    '1-1/4"',
    '1-1/2"',
    '2"',
  ]);
  assert.deepEqual(listTradeSizesForMaterial('Rigid'), ['1/2"', '3/4"', '1"']);

  const emt34 = filterPresetSpecs('EMT', '3/4"');
  assert.equal(emt34.length, 3);
  assert.ok(emt34.every((s) => s.conduit === '3/4" EMT'));

  const rigid2Fallback = filterPresetSpecs('Rigid', '2"');
  assert.equal(rigid2Fallback.length, 3);
});

test('formatCompactBenderLabel & conduitTypeFromSpec', () => {
  const ideal34 = BENDER_SPECS.find((s) => s.brand === 'Ideal' && s.conduit === '3/4" EMT')!;
  assert.equal(formatCompactBenderLabel(ideal34), 'Ideal 3/4" EMT');
  assert.equal(conduitTypeFromSpec(ideal34), 'EMT');

  const greenleeRigid = BENDER_SPECS.find((s) => s.conduit === '1" Rigid')!;
  assert.equal(formatCompactBenderLabel(greenleeRigid), 'Greenlee 1" Rigid');
  assert.equal(conduitTypeFromSpec(greenleeRigid), 'Rigid');

  assert.equal(
    formatCompactBenderLabel({
      brand: 'Custom',
      model: 'custom',
      conduit: 'My 3/4 Shoe',
      centerlineRadius: 5.2,
      takeUp: 6,
      datum: 'arrow',
      customName: 'My 3/4 Shoe',
    }),
    'My 3/4 Shoe',
  );
});
