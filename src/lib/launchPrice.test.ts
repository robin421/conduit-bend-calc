import assert from 'node:assert/strict';
import { test } from 'node:test';

import { translate } from '../i18n/dictionaries.ts';
import { isLaunchPriceActive, priceAfterLaunch } from './launchPrice.ts';

test('只有商店价格正好是 4.99 美元时才说会涨价', () => {
  const usd = (localizedPrice: string, priceMicros = 4_990_000) => ({ localizedPrice, priceMicros, currency: 'USD' });
  assert.equal(priceAfterLaunch(usd('$4.99')), '$9.99');
  assert.equal(priceAfterLaunch(usd('US$4.99')), 'US$9.99');
  assert.equal(priceAfterLaunch(usd('4,99 $US')), '9,99 $US');
  assert.equal(priceAfterLaunch(usd('US$9.99', 9_990_000)), null, '涨价后提示自己消失');
  assert.equal(priceAfterLaunch({ localizedPrice: '$4.99', priceMicros: 4_990_000, currency: 'CAD' }), null);
  assert.equal(priceAfterLaunch(usd('٤٫٩٩ US$')), null);
  assert.equal(priceAfterLaunch({}), null);
  assert.equal(priceAfterLaunch(null), null);
});

test('提示显示到 1 月 31 日最后一刻', () => {
  assert.equal(isLaunchPriceActive(new Date(2027, 0, 31, 23, 59, 59).getTime()), true);
  assert.equal(isLaunchPriceActive(new Date(2027, 1, 1).getTime()), false);
});

test('两种语言都写明涨价后的价格和日期', () => {
  assert.match(translate('en', 'paywall.launchPrice', { price: 'US$9.99' }), /US\$9\.99 on Feb 1/);
  assert.match(translate('es', 'paywall.launchPrice', { price: 'US$9.99' }), /US\$9\.99 el 1 feb/);
});
