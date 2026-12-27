/**
 * 弯管器列表里"添加自己的弯管器"入口的纯逻辑：
 * 显示哪一个入口、点了去哪、从付费页返回后要不要重新打开列表。
 */

import type { ProAccess } from './iap.ts';
import type { ProEntryPoint, ProIntent } from './proFlow.ts';

/** 列表是从哪里打开的；返回时要回到同一处。 */
export type BenderListSurface = 'workbench' | 'settings';

export type BenderListEntryPoint = Extract<ProEntryPoint, 'bender_list' | 'bender_search_empty'>;

export interface CustomBenderEntry {
  entryPoint: BenderListEntryPoint;
  labelKey: 'benderSheet.addOwn' | 'benderSheet.addOwnPro';
  /** 未购用户直接到付费页，已购用户直接到添加页。 */
  target: 'paywall' | 'form';
}

/** 同一时刻只显示一个入口：平时固定在搜索框下，搜不到时放进空结果里。 */
export function resolveCustomBenderEntry(params: {
  access: ProAccess;
  hasSearch: boolean;
  resultCount: number;
}): CustomBenderEntry {
  const unlocked = params.access === 'unlocked';
  return {
    entryPoint: params.hasSearch && params.resultCount === 0 ? 'bender_search_empty' : 'bender_list',
    labelKey: unlocked ? 'benderSheet.addOwn' : 'benderSheet.addOwnPro',
    target: unlocked ? 'form' : 'paywall',
  };
}

export type BenderListPaywallParams = {
  triggerSource: 'bender_picker';
  intent: ProIntent;
  entryPoint: BenderListEntryPoint;
  returnToBenderList: BenderListSurface;
};

export function benderListPaywallParams(
  entryPoint: BenderListEntryPoint,
  surface: BenderListSurface,
): BenderListPaywallParams {
  return {
    triggerSource: 'bender_picker',
    intent: { kind: 'bender' },
    entryPoint,
    returnToBenderList: surface,
  };
}

/** 只有未解锁时的"返回"才回到列表；买完进入添加页（REPLACE）等其他离开方式不算。 */
export function shouldReturnToBenderList(params: {
  surface: BenderListSurface | undefined;
  access: ProAccess;
  actionType: string;
}): boolean {
  return (
    (params.surface === 'workbench' || params.surface === 'settings') &&
    params.access !== 'unlocked' &&
    (params.actionType === 'GO_BACK' || params.actionType === 'POP')
  );
}

let pendingReopen: BenderListSurface | null = null;

/** 付费页关闭时登记；原页面重新获得焦点时用 consumeBenderListReopen 取走。 */
export function requestBenderListReopen(surface: BenderListSurface): void {
  pendingReopen = surface;
}

export function consumeBenderListReopen(surface: BenderListSurface): boolean {
  if (pendingReopen !== surface) return false;
  pendingReopen = null;
  return true;
}
