import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isLaunchPriceActive, priceAfterLaunch } from './launchPrice.ts';

test('所有日期和价格均不显示涨价预告', () => {
  assert.equal(isLaunchPriceActive(new Date(2027, 0, 1).getTime()), false);
  assert.equal(isLaunchPriceActive(new Date(2027, 1, 1).getTime()), false);
  assert.equal(priceAfterLaunch({ localizedPrice: '$4.99', priceMicros: 4_990_000, currency: 'USD' }), null);
});
