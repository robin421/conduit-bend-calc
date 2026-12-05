/**
 * 顶部弯形 Tab 自定义顺序与使用频次持久化 Store + React Hook。
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import {
  BEND_TAB_ORDER_STORAGE_KEY,
  DEFAULT_BEND_TAB_ORDER,
  createDefaultBendTabOrderState,
  evaluateReorderSuggestion,
  moveRouteByDelta,
  normalizeBendTabOrder,
  parseBendTabOrderState,
  pinRouteToIndex,
  serializeBendTabOrderState,
  sortOrderByUsage,
  withPromptDismissed,
  withRecordedBendUsage,
  type BendTabOrderState,
  type ReorderSuggestion,
} from './bendTabOrderCore';
import type { BendWorkbenchRoute, SimpleStorage } from './lastBendStore';

let cachedState: BendTabOrderState = createDefaultBendTabOrderState();
let loaded = false;
const listeners = new Set<(state: BendTabOrderState) => void>();
const sessionSeenSignatures = new Set<string>();

function notify(next: BendTabOrderState): void {
  cachedState = next;
  for (const listener of listeners) {
    listener(next);
  }
}

function persist(next: BendTabOrderState, storage: SimpleStorage = AsyncStorage): void {
  void storage
    .setItem(BEND_TAB_ORDER_STORAGE_KEY, serializeBendTabOrderState(next))
    .catch(() => undefined);
}

export function getCachedBendTabOrderState(): BendTabOrderState {
  return cachedState;
}

export async function loadBendTabOrderState(
  storage: SimpleStorage = AsyncStorage,
): Promise<BendTabOrderState> {
  if (loaded) {
    return cachedState;
  }
  try {
    const raw = await storage.getItem(BEND_TAB_ORDER_STORAGE_KEY);
    cachedState = parseBendTabOrderState(raw);
  } catch {
    cachedState = createDefaultBendTabOrderState();
  }
  loaded = true;
  notify(cachedState);
  return cachedState;
}

export function subscribeBendTabOrder(
  listener: (state: BendTabOrderState) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 记录一次某弯形的有效计算（同一会话内按物理签名去重，单位切换不重复计分）。 */
export function recordBendTabUsage(
  route: BendWorkbenchRoute,
  signature: string,
  storage: SimpleStorage = AsyncStorage,
): boolean {
  if (!signature) return false;
  const dedupeKey = `${route}:${signature.replace(/\|(fractional|decimal|metric)$/, '')}`;
  if (sessionSeenSignatures.has(dedupeKey)) return false;
  sessionSeenSignatures.add(dedupeKey);
  const next = withRecordedBendUsage(cachedState, route);
  notify(next);
  persist(next, storage);
  return true;
}

export function setBendTabOrder(
  order: readonly BendWorkbenchRoute[],
  storage: SimpleStorage = AsyncStorage,
): void {
  const next: BendTabOrderState = {
    ...cachedState,
    order: normalizeBendTabOrder(order),
    hasCustomized: true,
  };
  notify(next);
  persist(next, storage);
}

export function moveBendTabByDelta(
  route: BendWorkbenchRoute,
  delta: -1 | 1,
  storage: SimpleStorage = AsyncStorage,
): void {
  setBendTabOrder(moveRouteByDelta(cachedState.order, route, delta), storage);
}

export function pinBendTabToPosition(
  route: BendWorkbenchRoute,
  targetIndex = 0,
  storage: SimpleStorage = AsyncStorage,
): void {
  setBendTabOrder(pinRouteToIndex(cachedState.order, route, targetIndex), storage);
}

export function applyUsageSortedOrder(storage: SimpleStorage = AsyncStorage): void {
  setBendTabOrder(sortOrderByUsage(cachedState.order, cachedState.usageCounts), storage);
}

export function resetBendTabOrderToDefault(storage: SimpleStorage = AsyncStorage): void {
  const next: BendTabOrderState = {
    ...cachedState,
    order: [...DEFAULT_BEND_TAB_ORDER],
    hasCustomized: false,
  };
  notify(next);
  persist(next, storage);
}

export function dismissBendTabReorderPrompt(
  route: BendWorkbenchRoute,
  storage: SimpleStorage = AsyncStorage,
): void {
  const next = withPromptDismissed(cachedState, route, Date.now());
  notify(next);
  persist(next, storage);
}

/** 供组件订阅当前顺序、使用频次与智能引导建议。 */
export function useBendTabOrder(): {
  state: BendTabOrderState;
  suggestion: ReorderSuggestion | null;
} {
  const [state, setState] = useState<BendTabOrderState>(cachedState);

  useEffect(() => {
    const unsubscribe = subscribeBendTabOrder(setState);
    if (!loaded) {
      void loadBendTabOrderState();
    } else {
      setState(cachedState);
    }
    return unsubscribe;
  }, []);

  return {
    state,
    suggestion: evaluateReorderSuggestion(state),
  };
}
