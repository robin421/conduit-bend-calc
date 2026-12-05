/**
 * 顶部弯形 Tab 顺序管理与基于使用习惯的智能引导纯函数逻辑（零 RN 依赖，供 Node 直接单测）。
 *
 * 设计原则：
 * - 绝不静默重排（保护工地单手肌肉记忆）；
 * - 仅在真实有效计算达成后累计频次；
 * - 当排在后半段（index >= 3，首屏需横滑）的弯形累计使用 >= 3 次且超过前排至少一项时，
 *   返回单行轻量引导建议；用户点 × 后冷却 14 天且总计最多提醒 2 次。
 */

import type { BendWorkbenchRoute } from './lastBendStore.ts';

export const BEND_TAB_ORDER_STORAGE_KEY = 'bendcalc:bend-tab-order:v1';

export const DEFAULT_BEND_TAB_ORDER: readonly BendWorkbenchRoute[] = [
  'Offset',
  'Stub',
  'ThreePointSaddle',
  'FourPointSaddle',
  'RollingOffset',
  'Kicked90',
];

/** 靠后弯形（index >= 3）达到多少次有效使用才触发置前引导。 */
export const REORDER_PROMPT_MIN_USES = 3;
/** 触发引导的最小当前索引（第 4~6 位，窄屏默认部分裁切/在屏外）。 */
export const REORDER_PROMPT_MIN_INDEX = 3;
/** 用户关闭引导后的冷却期（14 天）。 */
export const REORDER_PROMPT_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;
/** 最多主动提醒次数，避免反复打扰。 */
export const REORDER_PROMPT_MAX_DISMISSALS = 2;

export type BendUsageCounts = Record<BendWorkbenchRoute, number>;

export interface BendTabOrderState {
  order: BendWorkbenchRoute[];
  usageCounts: BendUsageCounts;
  hasCustomized: boolean;
  promptDismissedAt: number | null;
  promptDismissCount: number;
  lastPromptedRoute: BendWorkbenchRoute | null;
}

export interface ReorderSuggestion {
  route: BendWorkbenchRoute;
  currentIndex: number;
  usageCount: number;
  targetIndex: number;
}

const VALID_ROUTE_SET = new Set<string>(DEFAULT_BEND_TAB_ORDER);

function isValidRoute(value: unknown): value is BendWorkbenchRoute {
  return typeof value === 'string' && VALID_ROUTE_SET.has(value);
}

export function createEmptyUsageCounts(): BendUsageCounts {
  return {
    Offset: 0,
    Stub: 0,
    ThreePointSaddle: 0,
    FourPointSaddle: 0,
    RollingOffset: 0,
    Kicked90: 0,
  };
}

export function createDefaultBendTabOrderState(): BendTabOrderState {
  return {
    order: [...DEFAULT_BEND_TAB_ORDER],
    usageCounts: createEmptyUsageCounts(),
    hasCustomized: false,
    promptDismissedAt: null,
    promptDismissCount: 0,
    lastPromptedRoute: null,
  };
}

/** 归一化任意外部数组为合法的 6 项无重复全排列。 */
export function normalizeBendTabOrder(raw: unknown): BendWorkbenchRoute[] {
  const result: BendWorkbenchRoute[] = [];
  const seen = new Set<BendWorkbenchRoute>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (isValidRoute(item) && !seen.has(item)) {
        seen.add(item);
        result.push(item);
      }
    }
  }
  for (const fallback of DEFAULT_BEND_TAB_ORDER) {
    if (!seen.has(fallback)) {
      seen.add(fallback);
      result.push(fallback);
    }
  }
  return result;
}

export function normalizeUsageCounts(raw: unknown): BendUsageCounts {
  const counts = createEmptyUsageCounts();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return counts;
  }
  const record = raw as Record<string, unknown>;
  for (const route of DEFAULT_BEND_TAB_ORDER) {
    const val = record[route];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      counts[route] = Math.min(9999, Math.floor(val));
    }
  }
  return counts;
}

export function parseBendTabOrderState(raw: string | null | undefined): BendTabOrderState {
  if (!raw) return createDefaultBendTabOrderState();
  try {
    const parsed = JSON.parse(raw) as Partial<BendTabOrderState>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createDefaultBendTabOrderState();
    }
    return {
      order: normalizeBendTabOrder(parsed.order),
      usageCounts: normalizeUsageCounts(parsed.usageCounts),
      hasCustomized: Boolean(parsed.hasCustomized),
      promptDismissedAt:
        typeof parsed.promptDismissedAt === 'number' &&
        Number.isFinite(parsed.promptDismissedAt) &&
        parsed.promptDismissedAt > 0
          ? parsed.promptDismissedAt
          : null,
      promptDismissCount:
        typeof parsed.promptDismissCount === 'number' &&
        Number.isFinite(parsed.promptDismissCount) &&
        parsed.promptDismissCount >= 0
          ? Math.floor(parsed.promptDismissCount)
          : 0,
      lastPromptedRoute: isValidRoute(parsed.lastPromptedRoute)
        ? parsed.lastPromptedRoute
        : null,
    };
  } catch {
    return createDefaultBendTabOrderState();
  }
}

export function serializeBendTabOrderState(state: BendTabOrderState): string {
  return JSON.stringify(state);
}

/** 移动某弯形前移(-1)或后移(+1)一位。 */
export function moveRouteByDelta(
  order: readonly BendWorkbenchRoute[],
  route: BendWorkbenchRoute,
  delta: -1 | 1,
): BendWorkbenchRoute[] {
  const normalized = normalizeBendTabOrder(order);
  const idx = normalized.indexOf(route);
  const target = idx + delta;
  if (idx < 0 || target < 0 || target >= normalized.length) {
    return normalized;
  }
  const next = [...normalized];
  const [moved] = next.splice(idx, 1);
  next.splice(target, 0, moved);
  return next;
}

/** 将某弯形置顶到目标位（默认第 1 位，index=0）。 */
export function pinRouteToIndex(
  order: readonly BendWorkbenchRoute[],
  route: BendWorkbenchRoute,
  targetIndex = 0,
): BendWorkbenchRoute[] {
  const normalized = normalizeBendTabOrder(order);
  const idx = normalized.indexOf(route);
  if (idx < 0) return normalized;
  const clamped = Math.max(0, Math.min(normalized.length - 1, targetIndex));
  if (idx === clamped) return normalized;
  const next = [...normalized];
  const [moved] = next.splice(idx, 1);
  next.splice(clamped, 0, moved);
  return next;
}

/** 按使用次数从高到低稳定排序（同次数保持当前相对顺序）。 */
export function sortOrderByUsage(
  order: readonly BendWorkbenchRoute[],
  usageCounts: BendUsageCounts,
): BendWorkbenchRoute[] {
  const normalized = normalizeBendTabOrder(order);
  return normalized
    .map((route, index) => ({ route, index, count: usageCounts[route] ?? 0 }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.index - b.index))
    .map((entry) => entry.route);
}

/** 累加一次某弯形的有效使用次数。 */
export function withRecordedBendUsage(
  state: BendTabOrderState,
  route: BendWorkbenchRoute,
): BendTabOrderState {
  if (!isValidRoute(route)) return state;
  return {
    ...state,
    usageCounts: {
      ...state.usageCounts,
      [route]: Math.min(9999, (state.usageCounts[route] ?? 0) + 1),
    },
  };
}

/** 记录用户主动忽略排序建议。 */
export function withPromptDismissed(
  state: BendTabOrderState,
  route: BendWorkbenchRoute,
  now = Date.now(),
): BendTabOrderState {
  return {
    ...state,
    promptDismissedAt: now,
    promptDismissCount: state.promptDismissCount + 1,
    lastPromptedRoute: route,
  };
}

/**
 * 评估当前是否应向用户展示顶部轻提示（引导把高频后排弯形前移）。
 * 规则：
 * 1. 未超过忽略次数上限，且不在 14 天冷却期内；
 * 2. 在 index >= 3（第 4~6 位）中找出使用次数 >= 3 的最高频弯形；
 * 3. 该弯形使用次数严格高于当前前 3 位中的至少一个弯形（确属用户高频工具）。
 */
export function evaluateReorderSuggestion(
  state: BendTabOrderState,
  now = Date.now(),
): ReorderSuggestion | null {
  if (state.promptDismissCount >= REORDER_PROMPT_MAX_DISMISSALS) {
    return null;
  }
  if (
    state.promptDismissedAt !== null &&
    now - state.promptDismissedAt < REORDER_PROMPT_COOLDOWN_MS
  ) {
    return null;
  }

  const order = normalizeBendTabOrder(state.order);
  const frontMin = Math.min(
    ...order.slice(0, REORDER_PROMPT_MIN_INDEX).map((r) => state.usageCounts[r] ?? 0),
  );

  let best: ReorderSuggestion | null = null;
  for (let i = REORDER_PROMPT_MIN_INDEX; i < order.length; i += 1) {
    const route = order[i];
    const count = state.usageCounts[route] ?? 0;
    if (count < REORDER_PROMPT_MIN_USES) continue;
    if (count <= frontMin) continue;
    if (!best || count > best.usageCount) {
      const topCount = state.usageCounts[order[0]] ?? 0;
      best = {
        route,
        currentIndex: i,
        usageCount: count,
        targetIndex: count >= topCount ? 0 : 1,
      };
    }
  }
  return best;
}

/** 返回总使用次数。 */
export function totalBendUsageCount(usageCounts: BendUsageCounts): number {
  let sum = 0;
  for (const route of DEFAULT_BEND_TAB_ORDER) {
    sum += usageCounts[route] ?? 0;
  }
  return sum;
}

/** 将 BendWorkbenchRoute 映射为规范化 tool_name，便于埋点对齐。 */
export function bendRouteToToolName(route: BendWorkbenchRoute): string {
  switch (route) {
    case 'Offset':
      return 'offset';
    case 'Stub':
      return 'stub';
    case 'ThreePointSaddle':
      return 'three_point_saddle';
    case 'FourPointSaddle':
      return 'four_point_saddle';
    case 'RollingOffset':
      return 'rolling_offset';
    case 'Kicked90':
      return 'kicked_90';
  }
}
