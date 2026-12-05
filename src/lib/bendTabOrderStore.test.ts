import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DEFAULT_BEND_TAB_ORDER,
  REORDER_PROMPT_COOLDOWN_MS,
  bendRouteToToolName,
  createDefaultBendTabOrderState,
  evaluateReorderSuggestion,
  moveRouteByDelta,
  normalizeBendTabOrder,
  parseBendTabOrderState,
  pinRouteToIndex,
  serializeBendTabOrderState,
  sortOrderByUsage,
  totalBendUsageCount,
  withPromptDismissed,
  withRecordedBendUsage,
} from './bendTabOrderCore.ts';

test('normalizeBendTabOrder：补齐缺失、剔除重复与非法路由', () => {
  assert.deepEqual(normalizeBendTabOrder(null), [...DEFAULT_BEND_TAB_ORDER]);
  assert.deepEqual(
    normalizeBendTabOrder(['RollingOffset', 'RollingOffset', 'InvalidRoute', 'Stub']),
    ['RollingOffset', 'Stub', 'Offset', 'ThreePointSaddle', 'FourPointSaddle', 'Kicked90'],
  );
});

test('parseBendTabOrderState & serialize：容错损坏 JSON 与非法字段', () => {
  const fallback = parseBendTabOrderState('{bad json');
  assert.deepEqual(fallback.order, [...DEFAULT_BEND_TAB_ORDER]);
  assert.equal(fallback.promptDismissCount, 0);

  let state = createDefaultBendTabOrderState();
  state = withRecordedBendUsage(state, 'RollingOffset');
  state = withRecordedBendUsage(state, 'RollingOffset');
  state = withPromptDismissed(state, 'RollingOffset', 1_700_000_000_000);
  const raw = serializeBendTabOrderState(state);
  const restored = parseBendTabOrderState(raw);
  assert.equal(restored.usageCounts.RollingOffset, 2);
  assert.equal(restored.promptDismissCount, 1);
  assert.equal(restored.lastPromptedRoute, 'RollingOffset');
});

test('moveRouteByDelta / pinRouteToIndex / sortOrderByUsage：稳定精准调整顺序', () => {
  const movedUp = moveRouteByDelta(DEFAULT_BEND_TAB_ORDER, 'RollingOffset', -1);
  assert.equal(movedUp[3], 'RollingOffset');
  assert.equal(movedUp[4], 'FourPointSaddle');

  // 边界不越界
  assert.deepEqual(moveRouteByDelta(DEFAULT_BEND_TAB_ORDER, 'Offset', -1), [
    ...DEFAULT_BEND_TAB_ORDER,
  ]);

  const pinned = pinRouteToIndex(DEFAULT_BEND_TAB_ORDER, 'Kicked90', 0);
  assert.equal(pinned[0], 'Kicked90');
  assert.equal(pinned.length, 6);

  const sorted = sortOrderByUsage(DEFAULT_BEND_TAB_ORDER, {
    Offset: 2,
    Stub: 0,
    ThreePointSaddle: 5,
    FourPointSaddle: 0,
    RollingOffset: 7,
    Kicked90: 2,
  });
  assert.deepEqual(sorted, [
    'RollingOffset',
    'ThreePointSaddle',
    'Offset',
    'Kicked90',
    'Stub',
    'FourPointSaddle',
  ]);
  assert.equal(totalBendUsageCount({
    Offset: 2,
    Stub: 0,
    ThreePointSaddle: 5,
    FourPointSaddle: 0,
    RollingOffset: 7,
    Kicked90: 2,
  }), 16);
});

test('evaluateReorderSuggestion：仅后排弯形高频使用才引导，且严格遵守冷却与次数上限', () => {
  const t0 = 1_700_000_000_000;
  let state = createDefaultBendTabOrderState();

  // 仅使用 2 次不触发
  state = withRecordedBendUsage(state, 'RollingOffset');
  state = withRecordedBendUsage(state, 'RollingOffset');
  assert.equal(evaluateReorderSuggestion(state, t0), null);

  // 达到 3 次且高于前排最低(0)，触发推荐置顶到第 1 位
  state = withRecordedBendUsage(state, 'RollingOffset');
  const suggestion = evaluateReorderSuggestion(state, t0);
  assert.ok(suggestion);
  assert.equal(suggestion.route, 'RollingOffset');
  assert.equal(suggestion.currentIndex, 4);
  assert.equal(suggestion.targetIndex, 0);

  // 如果前排 Offset 用了 10 次，Rolling 用了 3 次，则建议放到第 2 位 (index 1)
  const stateWithHotOffset = {
    ...state,
    usageCounts: { ...state.usageCounts, Offset: 10 },
  };
  const secondPosSuggestion = evaluateReorderSuggestion(stateWithHotOffset, t0);
  assert.ok(secondPosSuggestion);
  assert.equal(secondPosSuggestion.targetIndex, 1);

  // 用户关闭后 14 天内不重复打扰
  const dismissedOnce = withPromptDismissed(state, 'RollingOffset', t0);
  assert.equal(evaluateReorderSuggestion(dismissedOnce, t0 + REORDER_PROMPT_COOLDOWN_MS - 1000), null);
  assert.ok(evaluateReorderSuggestion(dismissedOnce, t0 + REORDER_PROMPT_COOLDOWN_MS + 1000));

  // 忽略 2 次后永久不再主动打扰
  const dismissedTwice = withPromptDismissed(
    dismissedOnce,
    'RollingOffset',
    t0 + REORDER_PROMPT_COOLDOWN_MS + 1000,
  );
  assert.equal(
    evaluateReorderSuggestion(dismissedTwice, t0 + REORDER_PROMPT_COOLDOWN_MS * 10),
    null,
  );
});

test('bendRouteToToolName：与 Amplitude 规范 tool_name 完全一致', () => {
  assert.equal(bendRouteToToolName('Offset'), 'offset');
  assert.equal(bendRouteToToolName('Stub'), 'stub');
  assert.equal(bendRouteToToolName('ThreePointSaddle'), 'three_point_saddle');
  assert.equal(bendRouteToToolName('FourPointSaddle'), 'four_point_saddle');
  assert.equal(bendRouteToToolName('RollingOffset'), 'rolling_offset');
  assert.equal(bendRouteToToolName('Kicked90'), 'kicked_90');
});
