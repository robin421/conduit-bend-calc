import assert from 'node:assert/strict';
import test from 'node:test';

import { OFFSET_ANGLES } from '../../constants.ts';
import { legacySizeToSpec } from '../geometry/benderSpecs.ts';
import { offsetFeasibility } from '../feasibility/feasibility.ts';
import { buildOffsetComparison } from './offsetComparison.ts';
import { calculateOffset, calculateOffsetMarks } from './offset.ts';

const spec = legacySizeToSpec('3/4');
const input = { heightInches: 6, angle: 30 as const, spec, calibrationOffset: 0, obstacleInches: null };

test('6 inch offset compares every preset with the single-angle calculation', () => {
  const comparison = buildOffsetComparison(input);
  assert.deepEqual(comparison.rows.map(row => row.angle), [...OFFSET_ANGLES]);
  for (const row of comparison.rows) {
    const single = calculateOffset(6, row.angle, spec.centerlineRadius);
    assert.ok(single);
    assert.equal(row.spacingInches, single.distanceBetweenBends);
    assert.equal(row.shrinkInches, single.shrink);
    assert.equal(row.runStatus, 'unchecked');
    assert.deepEqual(row.feasibility, offsetFeasibility(single.geometry.vertexSpacing, row.angle, spec));
    assert.equal(row.status, row.feasibility.status);
  }
  assert.equal(comparison.current?.angle, 30);
  assert.equal(comparison.alternative?.angle, 45);
  assert.equal(comparison.current?.spacingInches, 12);
  assert.equal(comparison.current?.shrinkInches, 1.5);
  assert.ok(Math.abs(comparison.alternative!.spacingInches - 8.4) < 1e-9);
  assert.equal(comparison.alternative?.shrinkInches, 2.25);
});

test('10 inch obstacle distance combines run and straight-length checks', () => {
  const comparison = buildOffsetComparison({ ...input, obstacleInches: 10 });
  for (const row of comparison.rows) {
    const marks = calculateOffsetMarks(10, row.spacingInches, row.shrinkInches);
    assert.ok(marks);
    assert.equal(row.runStatus, marks.insufficientRun ? 'impossible' : 'feasible');
  }
  assert.deepEqual(comparison.rows.slice(0, 4).map(row => row.status), Array(4).fill('impossible'));
  assert.equal(comparison.rows[4].status, 'feasible');
  assert.equal(comparison.rows[5].status, 'tight');
  assert.equal(comparison.alternative?.angle, 45);
});

test('calibration affects marks and spacing, not the physical straight clearance', () => {
  const before = buildOffsetComparison({ ...input, obstacleInches: 10 });
  const after = buildOffsetComparison({ ...input, obstacleInches: 10, calibrationOffset: -2 });
  for (const row of after.rows) {
    const original = before.rows.find(candidate => candidate.angle === row.angle)!;
    assert.equal(row.spacingInches, original.spacingInches - 2);
    assert.deepEqual(row.feasibility, original.feasibility);
    assert.equal(row.shrinkInches, original.shrinkInches);
  }
  assert.equal(before.current?.runStatus, 'impossible');
  assert.equal(after.current?.runStatus, 'feasible');
});

test('zero mark is insufficient and positive mark passes', () => {
  const atZero = buildOffsetComparison({ ...input, obstacleInches: 10.5 });
  const justAbove = buildOffsetComparison({ ...input, obstacleInches: 10.5001 });
  assert.equal(atZero.current?.runStatus, 'impossible');
  assert.equal(justAbove.current?.runStatus, 'feasible');
});

test('invalid input produces no comparison and no candidate', () => {
  for (const heightInches of [null, 0, -1, NaN, Infinity]) {
    assert.deepEqual(buildOffsetComparison({ ...input, heightInches }), { rows: [], current: null, alternative: null });
  }
  for (const obstacleInches of [0, -1, NaN, Infinity]) {
    assert.equal(buildOffsetComparison({ ...input, obstacleInches }).rows.length, 0);
  }
  assert.equal(buildOffsetComparison({ ...input, spec: { ...spec, centerlineRadius: 0 } }).rows.length, 0);
});

test('no passing alternative is reported when all angles fail the obstacle check', () => {
  const comparison = buildOffsetComparison({ ...input, obstacleInches: 0.01 });
  assert.ok(comparison.current);
  assert.equal(comparison.alternative, null);
  assert.ok(comparison.rows.every(row => row.status !== 'feasible'));
});

test('candidate search checks the next higher preset before the equally distant lower preset', () => {
  const comparison = buildOffsetComparison({ ...input, angle: 22.5 });
  assert.equal(comparison.alternative?.angle, 30);
});

test('units do not change physical values or eligibility', () => {
  const fraction = buildOffsetComparison({ ...input, obstacleInches: 10, unit: 'fractional' });
  const metric = buildOffsetComparison({ ...input, obstacleInches: 10, unit: 'metric' });
  assert.deepEqual(metric.rows.map(({ angle, spacingInches, shrinkInches, status, runStatus }) =>
    ({ angle, spacingInches, shrinkInches, status, runStatus })),
  fraction.rows.map(({ angle, spacingInches, shrinkInches, status, runStatus }) =>
    ({ angle, spacingInches, shrinkInches, status, runStatus })));
});
