import type { ProAccess } from './iap.ts';
import type { ConduitType } from './profile.ts';

export type BendScreen = 'Offset' | 'Stub' | 'ThreePointSaddle' | 'FourPointSaddle' | 'RollingOffset' | 'Kicked90';
export type ProIntent =
  | { kind: 'angle_compare' }
  | { kind: 'calibration' }
  | { kind: 'feasibility'; screen: BendScreen }
  | { kind: 'history' }
  | { kind: 'export' }
  | { kind: 'bender'; conduitTypeFilter?: ConduitType };
export type ProScene = 'angle_compare' | 'overview' | 'calibration' | 'feasibility' | 'history';
/**
 * 付费页的真实入口（埋点 `entry_point`）。`trigger_source` 的旧值不能改，
 * 设置页等来源会被它归成 `direct`，所以另用这个字段区分。
 */
export type ProEntryPoint =
  | 'angle_compare'
  | 'settings'
  | 'bender_list'
  | 'bender_search_empty'
  | 'history'
  | 'bend_alternatives'
  | 'calibration_save'
  | 'bender_setup'
  | 'pending_resume'
  | 'first_run'
  | 'pass_expired'
  | 'pass_upgrade'
  | 'other';
export type PurchasePhase = 'idle' | 'loading' | 'purchasing' | 'pending' | 'restoring' | 'cancelled' | 'error' | 'purchased' | 'restored';

export const PRO_SCENES: readonly { key: ProScene; label: string; title: string; description: string }[] = [
  { key: 'calibration', label: 'My bender', title: 'Dial in your own bender', description: 'One test bend helps you use your own take-up instead of the standard value.' },
  { key: 'feasibility', label: 'Bend options', title: 'Plan your bend with confidence', description: 'See straight-length checks and available alternatives for your current layout.' },
  { key: 'history', label: 'History & export', title: 'Keep your recent work handy', description: 'View your latest 20 bends and share a text copy with your crew.' },
];

const SOURCE_SCREENS: Record<string, BendScreen> = {
  offset: 'Offset', stub: 'Stub', three_point_saddle: 'ThreePointSaddle',
  four_point_saddle: 'FourPointSaddle', rolling_offset: 'RollingOffset', kicked_90: 'Kicked90',
};

/** 外部深链中的未知来源不作为任意文本上报。 */
export function normalizeProSource(source: string): string {
  const known = [
    'direct',
    'angle_compare',
    'pending_resume',
    'history_export',
    'history_limit',
    'bender_picker',
    'bender_screen',
    'calc_home_guidedcalibration',
    'calc_home_calibration',
    'guided_calibration_save',
    'full_fingerprint_save',
    'paywall_try_free',
    'first_run',
    'pass_expired',
    'pass_upgrade',
  ];
  if (known.includes(source)) return source;
  for (const prefix of Object.keys(SOURCE_SCREENS)) {
    if (source === `${prefix}_calibration` || source === `${prefix}_feasibility`) return source;
  }
  return 'direct';
}

const PRO_ENTRY_POINTS: ReadonlySet<string> = new Set<ProEntryPoint>([
  'angle_compare', 'settings', 'bender_list', 'bender_search_empty', 'history', 'bend_alternatives',
  'calibration_save', 'bender_setup', 'pending_resume', 'first_run', 'pass_expired', 'pass_upgrade', 'other',
]);

/**
 * 显式传入的入口优先，否则按原始 triggerSource 推断。
 * 校准保存必须显式传入：从设置页进校准再保存时，triggerSource 也是 `settings_screen`。
 */
export function resolveProEntryPoint(
  entryPoint: string | undefined,
  triggerSource: string | undefined,
): ProEntryPoint {
  if (entryPoint && PRO_ENTRY_POINTS.has(entryPoint)) return entryPoint as ProEntryPoint;
  if (triggerSource === 'angle_compare') return 'angle_compare';
  if (triggerSource === 'settings_screen') return 'settings';
  if (triggerSource === 'bender_picker') return 'bender_setup';
  if (triggerSource === 'pending_resume') return 'pending_resume';
  if (triggerSource === 'first_run' || triggerSource === 'pass_expired' || triggerSource === 'pass_upgrade') return triggerSource;
  if (triggerSource === 'history_export' || triggerSource === 'history_limit') return 'history';
  if (triggerSource && proIntentForSource(triggerSource).kind === 'feasibility') return 'bend_alternatives';
  return 'other';
}

/** 兼容已发布入口的 triggerSource，新入口优先传入显式 intent。 */
export function proIntentForSource(source: string): ProIntent {
  if (source === 'angle_compare') return { kind: 'angle_compare' };
  if (source === 'history_export') return { kind: 'export' };
  if (source === 'history_limit') return { kind: 'history' };
  if (source === 'bender_picker') return { kind: 'bender' };
  if (source.endsWith('_feasibility')) {
    const screen = SOURCE_SCREENS[source.slice(0, -'_feasibility'.length)];
    if (screen) return { kind: 'feasibility', screen };
  }
  return { kind: 'calibration' };
}

export function sceneForIntent(intent: ProIntent): ProScene {
  if (intent.kind === 'angle_compare') return 'angle_compare';
  if (intent.kind === 'feasibility') return 'feasibility';
  if (intent.kind === 'history' || intent.kind === 'export') return 'history';
  return 'calibration';
}

/** 付费页标题讲什么：添加自己的弯管器时先讲这件事，不被校准草稿的标题盖掉。 */
export function paywallHeadline(params: {
  intent: ProIntent;
  scene: ProScene;
  hasCalibrationDraft: boolean;
  hiddenHistoryCount: number;
  /** 自动弹出的首次付费页，顶部放的是用户刚算出的结果。 */
  hasFirstRunResult?: boolean;
}): 'first_run' | 'own_bender' | 'calibration_draft' | 'hidden_history' | 'scene' {
  if (params.hasFirstRunResult) return 'first_run';
  if (params.scene === 'calibration') {
    if (params.intent.kind === 'bender') return 'own_bender';
    if (params.hasCalibrationDraft) return 'calibration_draft';
  }
  if (params.scene === 'history' && params.hiddenHistoryCount > 0) return 'hidden_history';
  return 'scene';
}

/** 为添加弯管器而买的，买成后直接进入添加页；恢复购买和其他任务仍由用户点继续。 */
export function shouldOpenBenderFormAfterPurchase(params: {
  intent: ProIntent;
  previousPhase: PurchasePhase;
  phase: PurchasePhase;
  access: ProAccess;
}): boolean {
  return (
    params.intent.kind === 'bender' &&
    params.phase === 'purchased' &&
    params.previousPhase !== 'purchased' &&
    params.access === 'unlocked'
  );
}

export function proContinueLabel(intent: ProIntent): string {
  switch (intent.kind) {
    case 'angle_compare': return 'View all 6 angles';
    case 'calibration': return 'Start bender calibration';
    case 'feasibility': return 'See my bend alternatives';
    case 'history': return 'View my recent bends';
    case 'export': return 'Review bends before export';
    case 'bender': return 'Continue adding my bender';
  }
}

/** 仅保存后续任务类别，不保存计算输入、付款 token 或收据。 */
export function parseProIntent(raw: string | null): ProIntent | null {
  try {
    const value = JSON.parse(raw ?? 'null') as ProIntent | null;
    if (!value || typeof value !== 'object') return null;
    if (value.kind === 'angle_compare') return { kind: 'angle_compare' };
    if (value.kind === 'calibration' || value.kind === 'history' || value.kind === 'export') return { kind: value.kind };
    if (value.kind === 'bender') return value.conduitTypeFilter === 'Rigid' || value.conduitTypeFilter === 'EMT'
      ? { kind: 'bender', conduitTypeFilter: value.conduitTypeFilter } : { kind: 'bender' };
    if (value.kind === 'feasibility' && Object.values(SOURCE_SCREENS).includes(value.screen)) return { kind: 'feasibility', screen: value.screen };
    return null;
  } catch { return null; }
}

export function purchaseBusy(phase: PurchasePhase): boolean {
  return phase === 'loading' || phase === 'purchasing' || phase === 'restoring' || phase === 'pending';
}
