import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseResultSummary } from './paywallResult.ts';

test('六种弯形的历史摘要都能拆成标签和数值，英寸分数保持原样', () => {
  const cases: Array<[string, Array<[string, string]>]> = [
    ['M1 24-7/8" · M2 36-7/8" · spacing 12"', [['m1', '24-7/8"'], ['m2', '36-7/8"'], ['spacing', '12"']]],
    ['Spacing 12" · shrink 1-1/2"', [['spacing', '12"'], ['shrink', '1-1/2"']]],
    ['Mark at 7"', [['mark', '7"']]],
    ['Spacing 15" · shrink 1-1/8" · span 30"', [['spacing', '15"'], ['shrink', '1-1/8"'], ['span', '30"']]],
    ['Spacing 305 mm · rotation 36.9°', [['spacing', '305 mm'], ['rotation', '36.9°']]],
    ['Total gain 3-1/4"', [['gain', '3-1/4"']]],
  ];
  for (const [summary, expected] of cases) {
    assert.deepEqual(parseResultSummary(summary).map((part) => [part.label, part.value]), expected);
  }
});

test('认不出的摘要整体放弃，不会只显示一半', () => {
  for (const summary of ['', 'Spacing', 'Spacing 12" · wobble 3"', 'something else']) {
    assert.deepEqual(parseResultSummary(summary), []);
  }
});
