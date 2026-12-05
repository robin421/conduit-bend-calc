/**
 * 记住用户上次在弯管工作台打开的弯形（Native 启动直达工作台核心支撑）。
 * 纯函数 + AsyncStorage 持久化，非法值自动回退到 Offset。
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

export type BendWorkbenchRoute =
  | 'Offset'
  | 'Stub'
  | 'ThreePointSaddle'
  | 'FourPointSaddle'
  | 'RollingOffset'
  | 'Kicked90';

export const BEND_WORKBENCH_ROUTES: readonly BendWorkbenchRoute[] = [
  'Offset',
  'Stub',
  'ThreePointSaddle',
  'FourPointSaddle',
  'RollingOffset',
  'Kicked90',
];

export const DEFAULT_BEND_ROUTE: BendWorkbenchRoute = 'Offset';
export const LAST_BEND_STORAGE_KEY = 'bendcalc:last-bend-route:v1';

export interface SimpleStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export function isBendWorkbenchRoute(value: unknown): value is BendWorkbenchRoute {
  return (
    typeof value === 'string' &&
    (BEND_WORKBENCH_ROUTES as readonly string[]).includes(value)
  );
}

export function parseLastBendRoute(raw: string | null | undefined): BendWorkbenchRoute {
  return isBendWorkbenchRoute(raw) ? raw : DEFAULT_BEND_ROUTE;
}

let cachedRoute: BendWorkbenchRoute = DEFAULT_BEND_ROUTE;
let loaded = false;
const listeners = new Set<(route: BendWorkbenchRoute) => void>();

export function getCachedLastBendRoute(): BendWorkbenchRoute {
  return cachedRoute;
}

export async function loadLastBendRoute(
  storage: SimpleStorage = AsyncStorage,
): Promise<BendWorkbenchRoute> {
  if (loaded) {
    return cachedRoute;
  }
  try {
    const raw = await storage.getItem(LAST_BEND_STORAGE_KEY);
    cachedRoute = parseLastBendRoute(raw);
  } catch {
    cachedRoute = DEFAULT_BEND_ROUTE;
  }
  loaded = true;
  return cachedRoute;
}

export function saveLastBendRoute(
  route: BendWorkbenchRoute,
  storage: SimpleStorage = AsyncStorage,
): void {
  if (!isBendWorkbenchRoute(route)) {
    return;
  }
  cachedRoute = route;
  loaded = true;
  for (const listener of listeners) {
    listener(route);
  }
  void storage.setItem(LAST_BEND_STORAGE_KEY, route).catch(() => undefined);
}

export function subscribeLastBendRoute(
  listener: (route: BendWorkbenchRoute) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 仅供单测重置进程内缓存。 */
export function resetLastBendRouteCache(): void {
  cachedRoute = DEFAULT_BEND_ROUTE;
  loaded = false;
}
