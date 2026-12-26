import test from 'node:test';
import assert from 'node:assert/strict';

import { BENDER_SPECS } from '../constants.ts';
import { createCustomSpec } from '../calculators/geometry/benderSpecs.ts';
import { conduitSizeForSpec } from './conduitSize.ts';

test('conduitSizeForSpec：预设管径去引号，自定义规格不泄露用户命名', () => {
  assert.equal(conduitSizeForSpec(BENDER_SPECS[0]), '1/2 EMT');
  const custom = createCustomSpec("Bob's bender 555-1234", 4, 5);
  assert.ok(custom);
  assert.equal(conduitSizeForSpec(custom), 'custom');
});
