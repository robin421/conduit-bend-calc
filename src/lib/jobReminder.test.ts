import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseDeepLinkRoute } from './jobReminderCore.ts';

test('parseDeepLinkRoute: parses widget, shortcut, and reminder deep links', () => {
  assert.equal(parseDeepLinkRoute('conduitbendcalc://tool/Offset'), 'Offset');
  assert.equal(parseDeepLinkRoute('conduitbendcalc://tool/Stub'), 'Stub');
  assert.equal(parseDeepLinkRoute('conduitbendcalc://tool/ThreePointSaddle'), 'ThreePointSaddle');
  assert.equal(parseDeepLinkRoute('conduitbendcalc://tool/ConduitFill'), 'ConduitFill');
  assert.equal(parseDeepLinkRoute('Saddle'), 'ThreePointSaddle');
  assert.equal(parseDeepLinkRoute('Fill'), 'ConduitFill');
  assert.equal(parseDeepLinkRoute('90-stub'), 'Stub');
  assert.equal(parseDeepLinkRoute('unknown-route'), null);
  assert.equal(parseDeepLinkRoute(null), null);
});
