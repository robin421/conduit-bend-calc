import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  appendFractionDigit,
  backspaceFractionDraft,
  fractionDraftToInches,
  fractionDraftToText,
  isAtMinMeasurementStep,
  normalizeKeypadRawInit,
  nudgeFractionDraft,
  parseToFractionDraft,
  stepMeasurementText,
} from './fractionKeypadHelpers.ts';
import { sixteenthsTickFromInches } from './tapeRulerHintHelpers.ts';

test('fractionKeypadHelpers: 输入 4 再点 3/8 生成 4-3/8" = 4.375', () => {
  let d = parseToFractionDraft('');
  d = appendFractionDigit(d, '4');
  d = { ...d, sixteenths: 6 }; // 3/8
  assert.equal(fractionDraftToText(d), '4-3/8"');
  assert.equal(fractionDraftToInches(d), 4.375);

  // 退格先清分数，再清整数
  d = backspaceFractionDraft(d);
  assert.equal(fractionDraftToText(d), '4"');
  d = backspaceFractionDraft(d);
  assert.equal(fractionDraftToText(d), '');
  assert.equal(fractionDraftToInches(d), null);
});

test('fractionKeypadHelpers: nudge ±1/4" 跨整数进位/借位准确', () => {
  const d = parseToFractionDraft('5-7/8"');
  const up = nudgeFractionDraft(d, 4); // +1/4" -> 6-1/8"
  assert.equal(fractionDraftToText(up), '6-1/8"');
  const down = nudgeFractionDraft(up, -4);
  assert.equal(fractionDraftToText(down), '5-7/8"');
});

test('stepMeasurementText: fractional / decimal / metric 三单位步进且向下钳位不清空', () => {
  assert.equal(stepMeasurementText('6"', 'fractional', 1), '6-1/4"');
  assert.equal(stepMeasurementText('6"', 'fractional', -1), '5-3/4"');
  assert.equal(stepMeasurementText('1/4"', 'fractional', -1), '1/4"');
  assert.equal(stepMeasurementText('150', 'metric', 1), '160');
  assert.equal(stepMeasurementText('150', 'metric', -1), '140');
  assert.equal(stepMeasurementText('10', 'metric', -1), '10');
  assert.equal(stepMeasurementText('6', 'decimal', 1), '6.5');
  assert.equal(stepMeasurementText('0.5', 'decimal', -1), '0.5');

  assert.equal(isAtMinMeasurementStep('10', 'metric'), true);
  assert.equal(isAtMinMeasurementStep('20', 'metric'), false);
  assert.equal(isAtMinMeasurementStep('1/4"', 'fractional'), true);
  assert.equal(isAtMinMeasurementStep('1/2"', 'fractional'), false);
  assert.equal(isAtMinMeasurementStep('0.5', 'decimal'), true);
  assert.equal(isAtMinMeasurementStep('1', 'decimal'), false);
  assert.equal(isAtMinMeasurementStep('5', 'fractional', true), true);
  assert.equal(isAtMinMeasurementStep('10', 'fractional', true), false);
});

test('sixteenthsTickFromInches: 精确映射到 0..15 卷尺格位', () => {
  assert.equal(sixteenthsTickFromInches(12), 0);
  assert.equal(sixteenthsTickFromInches(25.5), 8);
  assert.equal(sixteenthsTickFromInches(4.375), 6);
  assert.equal(sixteenthsTickFromInches(25.6875), 11);
  assert.equal(sixteenthsTickFromInches(null), null);
});

test('normalizeKeypadRawInit: 公制避免小数点丢失成 10× 数值，西语逗号归一', () => {
  assert.equal(normalizeKeypadRawInit('152.4', false), '152');
  assert.equal(normalizeKeypadRawInit('152.4 mm', false), '152');
  assert.equal(normalizeKeypadRawInit('12,5', false), '13');
  assert.equal(normalizeKeypadRawInit('12,5', true), '12.5');
  assert.equal(normalizeKeypadRawInit('12.5.3', true), '12.53');
  assert.equal(normalizeKeypadRawInit('abc', false), '');
  assert.equal(normalizeKeypadRawInit('', true), '');
});
