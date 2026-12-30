/**
 * 付费页在手机端是最外层页面，直接盖住标签页和底栏；网页端仍在计算标签的栈里。
 * 放在标签页里面时要靠隐藏底栏来全屏，而底栏和页面分两步更新，开关付费页必然会跳一下。
 *
 * 这里只处理“两层导航”带来的差别，不 import react-native，便于 Node 单测。
 */

import { DEFAULT_BEND_TAB_ORDER } from '../lib/bendTabOrderCore.ts';
import { computePostCalibrationPopCount } from '../lib/pendingCalibrationDraftStore.ts';

export interface RouteLike {
  name: string;
  key?: string;
  state?: StateLike;
}

export interface StateLike {
  key?: string;
  index?: number;
  routes: readonly RouteLike[];
}

export const TABS_ROUTE = 'RootTabs' as const;
const CALC_TAB = 'CalcHome';

function innermostRouteName(from: RouteLike | undefined): string | undefined {
  let route = from;
  while (route?.state) {
    route = route.state.routes[route.state.index ?? route.state.routes.length - 1];
  }
  return route?.name;
}

/** 付费页下面真正显示的那一页：盖在标签页上时要一路找到最里层。 */
export function routeNameUnderneath(state: StateLike): string | undefined {
  return innermostRouteName(state.routes[(state.index ?? state.routes.length - 1) - 1]);
}

/** 自动付费页只盖在这些页面上；校准、弯管器设置等进行到一半的页面不打断。 */
const INTERRUPTIBLE_ROUTES: ReadonlySet<string> = new Set([
  ...DEFAULT_BEND_TAB_ORDER, 'Lookup', 'History', 'Settings',
]);

export function canInterruptWithPaywall(state: StateLike): boolean {
  const top = state.routes[state.index ?? state.routes.length - 1];
  return top?.name === TABS_ROUTE && INTERRUPTIBLE_ROUTES.has(innermostRouteName(top) ?? '');
}

/** 付费页是否盖在标签页外面（手机端）。 */
export function isAboveTabs(state: StateLike): boolean {
  return state.routes.some((route) => route.name === TABS_ROUTE);
}

/**
 * 买完自动套用校准后，计算栈里已经用不到的校准向导也要退掉，
 * 否则关掉付费页又回到刚做完的向导。没有可退的页面时返回 null。
 */
export function popFinishedCalibration(state: StateLike) {
  const tabs = state.routes.find((route) => route.name === TABS_ROUTE);
  const calcStack = tabs?.state?.routes.find((route) => route.name === CALC_TAB)?.state;
  if (!calcStack?.key) return null;
  const index = calcStack.index ?? calcStack.routes.length - 1;
  const names = calcStack.routes.slice(0, index + 1).map((route) => route.name);
  const count = computePostCalibrationPopCount([...names, 'Paywall'], names.length);
  if (count === null || count <= 1) return null;
  // 页面 dispatch 默认带上外层 Paywall 的 key，计算栈只接受自己栈内的来源页。
  const source = calcStack.routes[index]?.key;
  return { type: 'POP', payload: { count: count - 1 }, target: calcStack.key, source } as const;
}
