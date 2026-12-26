import type { BenderSpec } from '../constants.ts';

/** 计算器没有管径选项时的 conduit_size 取值。 */
export const CONDUIT_SIZE_NOT_SELECTED = 'not_selected';

/**
 * 埋点用管径，如 `1/2 EMT`。自定义弯管器的 conduit 字段存的是用户起的名字，
 * 属于用户输入，只上报 `custom`。
 */
export function conduitSizeForSpec(spec: BenderSpec): string {
  return spec.brand === 'Custom' ? 'custom' : spec.conduit.replace(/"/g, '');
}
