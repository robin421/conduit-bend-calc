/**
 * 弯形快切条的“就地换页”路由规则（仅 Native 使用）。
 *
 * native-stack 的 `replace` 会给新页面换一个 key：原生端拆掉整块屏幕再重建，
 * 中间 0.12–0.17 秒什么都没画，看起来就是整屏黑一下。
 * 栈顶和目标都是弯形页时，这里沿用原来的 key，只换名字和参数：
 * 原生屏幕不动，新旧内容在同一次提交里替换，不出现空帧。
 *
 * 其余情况（从付费页、校准页等替换过来，或普通 navigate / goBack）一律走原规则。
 * 不 import react-native，便于 Node 单测。
 */

import type { ParamListBase, Router, StackNavigationState } from '@react-navigation/native';

import { isBendWorkbenchRoute } from '../lib/lastBendStore.ts';

interface ReplaceLikeAction {
  type: string;
  payload?: object;
  source?: string;
  target?: string;
}

/** 可以就地换页时返回新的 state，否则返回 null（交给原规则）。 */
export function swapBendRouteInPlace<ParamList extends ParamListBase>(
  state: StackNavigationState<ParamList>,
  action: ReplaceLikeAction,
): StackNavigationState<ParamList> | null {
  if (action.type !== 'REPLACE') return null;
  if (action.target !== undefined && action.target !== state.key) return null;

  const { name, params } = (action.payload ?? {}) as { name?: unknown; params?: object };
  if (!isBendWorkbenchRoute(name) || !state.routeNames.some((item) => item === name)) return null;

  const top = state.routes[state.index];
  if (!top || !isBendWorkbenchRoute(top.name)) return null;
  // 发起页不是栈顶（例如它上面已盖了付费页）时，不能动栈顶。
  if (action.source !== undefined && action.source !== top.key) return null;

  const swapped = params === undefined ? { key: top.key, name } : { key: top.key, name, params };
  const routes = state.routes.map((route, index) =>
    index === state.index ? (swapped as typeof route) : route,
  );
  return { ...state, routes };
}

/** 供 `UNSTABLE_router` 使用：只覆盖 getStateForAction，其余沿用原路由器。 */
export function withInPlaceBendSwap<
  ParamList extends ParamListBase,
  Action extends ReplaceLikeAction,
>(
  original: Pick<Router<StackNavigationState<ParamList>, Action>, 'getStateForAction'>,
): Pick<Router<StackNavigationState<ParamList>, Action>, 'getStateForAction'> {
  return {
    getStateForAction(state, action, options) {
      return (
        swapBendRouteInPlace(state, action) ??
        original.getStateForAction(state, action, options)
      );
    },
  };
}
