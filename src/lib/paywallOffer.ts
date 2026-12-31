import { OFFSET_ANGLES, type OffsetAngle } from '../constants.ts';
import { PRO_SKU } from './iap.ts';
import { PRO_PASS_SKU } from './proPass.ts';
import type { ProPlan } from './proStore.ts';
import { formatLength, parseFieldValue, type UnitSystem } from './units.ts';

export type PriceSnapshot = {
  productPrice: string | null;
  passPrice: string | null;
  lifetimePriceAvailable: boolean;
  passPriceAvailable: boolean;
};

/** 选择失效时要求重新选择。绝不把已选商品替换成另一个再送交 Play。 */
export function paywallOffer(state: PriceSnapshot, upgrading: boolean, chosen: ProPlan | null) {
  const lifetime = state.lifetimePriceAvailable ? state.productPrice : null;
  const pass = !upgrading && state.passPriceAvailable ? state.passPrice : null;
  const shown = lifetime && pass ? 'both' : lifetime ? 'lifetime' : pass ? 'pass' : 'none';
  const plan = chosen ?? (lifetime ? 'lifetime' : pass ? 'pass' : null);
  const price = plan === 'pass' ? pass : plan === 'lifetime' ? lifetime : null;
  return {
    lifetime, pass, shown, price, selected: price ? plan : null,
    productId: !price ? null : plan === 'pass' ? PRO_PASS_SKU : PRO_SKU,
  } as const;
}

/** 本机计算页缓存仅用于呈现，不能写入购买意图或分析事件。 */
export function offsetContext(memory: Record<string, unknown> | null, unit: UnitSystem) {
  if (!memory || typeof memory.heightText !== 'string' ||
      !OFFSET_ANGLES.includes(memory.angle as OffsetAngle)) return null;
  const source = memory.inputUnit;
  if (source !== 'decimal' && source !== 'fractional' && source !== 'metric') return null;
  const height = parseFieldValue(memory.heightText, source);
  const obstacle = memory.obstacleDistanceText;
  if (!height || (typeof obstacle === 'string' && obstacle.trim() && !parseFieldValue(obstacle, source))) return null;
  return { height: formatLength(height, unit), angle: memory.angle as OffsetAngle };
}
