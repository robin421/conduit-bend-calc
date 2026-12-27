import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  convertLengthInputText,
  formatInputValueForUnit,
  formatLength,
  formatMeasurement,
  formatMetric,
  formatTotalInchesHint,
  inchesToMm,
  mmToInches,
  parseFieldValue,
  parseLength,
  parseMetric,
  sanitizeInputForUnit,
  MM_PER_INCH,
} from './units.ts';

test('换算：英寸与毫米互转', () => {
  assert.equal(MM_PER_INCH, 25.4);
  assert.equal(inchesToMm(1), 25.4);
  assert.equal(mmToInches(25.4), 1);
});

test('parseMetric: mm / cm / m / 缺省 mm', () => {
  assert.ok(Math.abs((parseMetric('150 mm') ?? 0) - 150 / 25.4) < 1e-9);
  assert.ok(Math.abs((parseMetric('150mm') ?? 0) - 150 / 25.4) < 1e-9);
  assert.ok(Math.abs((parseMetric('150') ?? 0) - 150 / 25.4) < 1e-9);
  assert.ok(Math.abs((parseMetric('15 cm') ?? 0) - 150 / 25.4) < 1e-9);
  assert.ok(Math.abs((parseMetric('1.5 m') ?? 0) - 1500 / 25.4) < 1e-9);
});

test('parseMetric: 非法输入返回 null', () => {
  assert.equal(parseMetric('abc'), null);
  assert.equal(parseMetric('-5 mm'), null);
  assert.equal(parseMetric('5 in'), null);
  assert.equal(parseMetric(''), null);
});

test('parseLength: 按单位系统分派（fractional/decimal 走 parseImperial）', () => {
  assert.equal(parseLength('2"', 'fractional'), 2);
  assert.equal(parseLength('2-1/2"', 'fractional'), 2.5);
  assert.equal(parseLength('2.5"', 'decimal'), 2.5);
  assert.equal(parseLength(`2' 3-1/2"`, 'decimal'), 27.5);
  assert.ok(Math.abs((parseLength('50.8 mm', 'metric') ?? 0) - 2) < 1e-9);
});

test('formatMetric: 保留 1 位小数，整数不带小数', () => {
  assert.equal(formatMetric(2), '50.8 mm');
  assert.equal(formatMetric(100 / 25.4), '100 mm');
});

test('formatLength: fractional 走 ft-in-分数格式', () => {
  assert.equal(formatLength(27.5, 'fractional'), `2' 3-1/2"`);
  assert.equal(formatLength(6, 'fractional'), '6"');
  assert.equal(formatLength(0.5, 'fractional'), '1/2"');
  assert.equal(formatLength(12, 'fractional'), `1'`);
});

test('formatLength: decimal 走 2 位小数去尾零', () => {
  assert.equal(formatLength(12, 'decimal'), '12"');
  assert.equal(formatLength(1.5, 'decimal'), '1.5"');
  assert.equal(formatLength(2.625, 'decimal'), '2.63"');
  assert.equal(formatLength(2.6, 'decimal'), '2.6"');
});

test('formatLength: metric 走 mm', () => {
  assert.equal(formatLength(1, 'metric'), '25.4 mm');
});

test('formatMeasurement: 三态拆成 value + unit', () => {
  assert.deepEqual(formatMeasurement(27.5, 'fractional'), {
    value: `2' 3-1/2"`,
    unit: '',
  });
  assert.deepEqual(formatMeasurement(6, 'fractional'), { value: '6"', unit: '' });
  assert.deepEqual(formatMeasurement(1.5, 'decimal'), { value: '1.5', unit: '"' });
  assert.deepEqual(formatMeasurement(2.625, 'decimal'), { value: '2.63', unit: '"' });
  assert.deepEqual(formatMeasurement(1, 'metric'), { value: '25.4', unit: 'mm' });
});

test('sanitizeInputForUnit: 切换单位时去掉残留符号', () => {
  // 核心 bug 场景：6" 切 metric → 6
  assert.equal(sanitizeInputForUnit('6"', 'metric'), '6');
  assert.equal(sanitizeInputForUnit('6″', 'metric'), '6');
  assert.equal(sanitizeInputForUnit('150 mm', 'fractional'), '150');
  assert.equal(sanitizeInputForUnit('150mm', 'fractional'), '150');
  assert.equal(sanitizeInputForUnit('1.5 m', 'fractional'), '1.5');
  assert.equal(sanitizeInputForUnit(`2' 3-1/2"`, 'metric'), '');
  assert.equal(sanitizeInputForUnit(`2' 3-1/2"`, 'fractional'), `2' 3-1/2"`);
});

test('sanitizeInputForUnit: 无符号/已合法/空白输入原样保留', () => {
  assert.equal(sanitizeInputForUnit('6', 'metric'), '6');
  assert.equal(sanitizeInputForUnit('6', 'fractional'), '6');
  assert.equal(sanitizeInputForUnit('6"', 'fractional'), '6"');
  assert.equal(sanitizeInputForUnit('6"', 'decimal'), '6"');
  assert.equal(sanitizeInputForUnit('150 mm', 'metric'), '150 mm');
  assert.equal(sanitizeInputForUnit('', 'metric'), '');
  assert.equal(sanitizeInputForUnit('   ', 'fractional'), '   ');
});

test('sanitizeInputForUnit: 非法残留直接清空', () => {
  assert.equal(sanitizeInputForUnit('abc', 'metric'), '');
  assert.equal(sanitizeInputForUnit('2-1/2"', 'metric'), '');
  assert.equal(sanitizeInputForUnit('1 ft 2-1/2 in', 'metric'), '');
  assert.equal(sanitizeInputForUnit('1 ft 2-1/2 in', 'fractional'), '1 ft 2-1/2 in');
});

test('convertLengthInputText: inch ↔ metric 物理长度换算', () => {
  assert.equal(convertLengthInputText('12', 'fractional', 'metric'), '305');
  assert.equal(convertLengthInputText('6"', 'fractional', 'metric'), '152');
  assert.equal(convertLengthInputText('6.5', 'decimal', 'metric'), '165');
  assert.equal(convertLengthInputText('305', 'metric', 'fractional'), "1'");
  assert.equal(convertLengthInputText('152', 'metric', 'fractional'), '6"');
  assert.equal(convertLengthInputText('305', 'metric', 'decimal'), '12.01');
  assert.equal(convertLengthInputText('', 'fractional', 'metric'), '');
  assert.equal(convertLengthInputText('6"', 'fractional', 'fractional'), '6"');
  assert.equal(formatInputValueForUnit(12, 'metric'), '305');
});

test('formatTotalInchesHint: 仅英制分数 >= 12" 显示纯英寸对照，避免 1\' 误读', () => {
  assert.equal(formatTotalInchesHint(12, 'fractional'), '= 12"');
  assert.equal(formatTotalInchesHint(25.5, 'fractional'), '= 25-1/2"');
  assert.equal(formatTotalInchesHint(37.5, 'fractional'), '= 37-1/2"');
  assert.equal(formatTotalInchesHint(11.5, 'fractional'), null);
  assert.equal(formatTotalInchesHint(6, 'fractional'), null);
  assert.equal(formatTotalInchesHint(12, 'decimal'), null);
  assert.equal(formatTotalInchesHint(12, 'metric'), null);
  assert.equal(formatTotalInchesHint(Number.NaN, 'fractional'), null);
});

test('parseFieldValue: 首帧初值与输入框使用同一套解析', () => {
  assert.equal(parseFieldValue(' 6" ', 'fractional'), 6);
  assert.equal(parseFieldValue('254', 'metric'), 10);
  assert.equal(parseFieldValue('', 'fractional'), null);
  assert.equal(parseFieldValue('0', 'fractional'), null);
  assert.equal(parseFieldValue('abc', 'metric'), null);
  assert.equal(parseFieldValue('45°', 'fractional', true), 45);
  assert.equal(parseFieldValue('22,5°', 'metric', true), 22.5);
  assert.equal(parseFieldValue('90', 'fractional', true), null);
  assert.equal(parseFieldValue('0', 'fractional', true), null);
});

test('parseMetric: 西语小数逗号归一，多逗号仍拒绝', () => {
  assert.ok(Math.abs((parseMetric('12,5') ?? 0) - 12.5 / 25.4) < 1e-9);
  assert.ok(Math.abs((parseMetric('1,5 m') ?? 0) - 1500 / 25.4) < 1e-9);
  assert.equal(parseMetric('1,2,3'), null);
  assert.equal(parseMetric('12,5,0 mm'), null);
});

test('3/4 EMT 30° Offset 英制↔公制 Shrink 换算一致', () => {
  const heightInches = 6; // 152.4 mm
  const shrinkInches = heightInches * 0.25; // 1.5" = 38.1 mm
  assert.deepEqual(formatMeasurement(shrinkInches, 'fractional'), { value: '1-1/2"', unit: '' });
  assert.deepEqual(formatMeasurement(shrinkInches, 'metric'), { value: '38.1', unit: 'mm' });
  const heightMm150Inches = parseMetric('150 mm')!;
  assert.deepEqual(formatMeasurement(heightMm150Inches * 0.25, 'metric'), { value: '37.5', unit: 'mm' });
});
