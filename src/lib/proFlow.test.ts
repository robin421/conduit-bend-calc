import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeProSource, parseProIntent, paywallHeadline, proContinueLabel, proIntentForSource, purchaseBusy, PRO_SCENES, resolveProEntryPoint, sceneForIntent, shouldOpenBenderFormAfterPurchase } from './proFlow.ts';

test('所有付费来源保留正确后续任务，预览场景与下一步明确区分', () => {
  const screens = { offset: 'Offset', stub: 'Stub', three_point_saddle: 'ThreePointSaddle', four_point_saddle: 'FourPointSaddle', rolling_offset: 'RollingOffset', kicked_90: 'Kicked90' };
  for (const [source, screen] of Object.entries(screens)) {
    assert.deepEqual(proIntentForSource(`${source}_feasibility`), { kind: 'feasibility', screen });
    assert.equal(sceneForIntent(proIntentForSource(`${source}_feasibility`)), 'feasibility');
  }
  for (const [source, kind] of [['history_export', 'export'], ['history_limit', 'history'], ['bender_picker', 'bender'], ['direct', 'calibration']]) {
    const intent = proIntentForSource(source);
    assert.equal(intent.kind, kind);
    assert.ok(proContinueLabel(intent).length > 0);
    assert.deepEqual(parseProIntent(JSON.stringify(intent)), intent);
  }
});

test('恢复意图仅保留任务类型，损坏或伪造目标不会被导航执行', () => {
  assert.equal(parseProIntent('broken'), null);
  assert.equal(parseProIntent('{"kind":"feasibility","screen":"Paywall"}'), null);
  assert.equal(parseProIntent('{"kind":"unknown"}'), null);
  assert.deepEqual(parseProIntent('{"kind":"calibration","purchaseToken":"secret","height":150}'), { kind: 'calibration' });
  assert.ok(purchaseBusy('pending'));
  assert.ok(purchaseBusy('purchasing'));
  assert.equal(purchaseBusy('cancelled'), false);
});

test('normalizeProSource：白名单放行先测后锁新来源并归一未知来源为 direct', () => {
  assert.equal(normalizeProSource('guided_calibration_save'), 'guided_calibration_save');
  assert.equal(normalizeProSource('full_fingerprint_save'), 'full_fingerprint_save');
  assert.equal(normalizeProSource('bender_screen'), 'bender_screen');
  assert.equal(normalizeProSource('paywall_try_free'), 'paywall_try_free');
  assert.equal(normalizeProSource('offset_calibration'), 'offset_calibration');
  assert.equal(normalizeProSource('unknown_deeplink_injection'), 'direct');
});

test('entry_point 区分真实入口，trigger_source 的旧值不变', () => {
  // 设置页按钮没有改动，仍只传 triggerSource。
  assert.equal(resolveProEntryPoint(undefined, 'settings_screen'), 'settings');
  assert.equal(normalizeProSource('settings_screen'), 'direct');
  // 从设置页或列表进校准再保存，原始来源相同，靠显式入口区分。
  for (const source of ['settings_screen', 'settings_sheet', 'workbench_sheet', 'guided_calibration_save']) {
    assert.equal(resolveProEntryPoint('calibration_save', source), 'calibration_save');
  }
  assert.equal(resolveProEntryPoint(undefined, 'history_export'), 'history');
  assert.equal(resolveProEntryPoint(undefined, 'history_limit'), 'history');
  assert.equal(resolveProEntryPoint(undefined, 'offset_feasibility'), 'bend_alternatives');
  assert.equal(resolveProEntryPoint(undefined, 'kicked_90_feasibility'), 'bend_alternatives');
  assert.equal(resolveProEntryPoint(undefined, 'bender_picker'), 'bender_setup');
  assert.equal(resolveProEntryPoint(undefined, 'pending_resume'), 'pending_resume');
  assert.equal(resolveProEntryPoint('first_run', 'first_run'), 'first_run');
  assert.equal(normalizeProSource('first_run'), 'first_run');
  assert.equal(resolveProEntryPoint(undefined, undefined), 'other');
  assert.equal(resolveProEntryPoint('injected<script>', 'unknown_feasibility'), 'other');
});

test('添加自己的弯管器时，付费页标题先讲这件事，不被校准草稿盖掉；历史排最后', () => {
  const base = { scene: 'calibration', hasCalibrationDraft: true, hiddenHistoryCount: 5 } as const;
  assert.equal(paywallHeadline({ ...base, intent: { kind: 'bender' } }), 'own_bender');
  assert.equal(paywallHeadline({ ...base, intent: { kind: 'calibration' }, hasFirstRunResult: true }), 'first_run');
  assert.equal(paywallHeadline({ ...base, intent: { kind: 'calibration' } }), 'calibration_draft');
  assert.equal(paywallHeadline({ ...base, intent: { kind: 'calibration' }, hasCalibrationDraft: false }), 'scene');
  assert.equal(paywallHeadline({ ...base, intent: { kind: 'bender' }, scene: 'history' }), 'hidden_history');
  assert.equal(paywallHeadline({ ...base, intent: { kind: 'bender' }, scene: 'feasibility' }), 'scene');
  assert.equal(PRO_SCENES.at(-1)?.key, 'history');
});

test('为添加弯管器而买的，买成那一刻自动进入添加页；其他情况仍由用户点继续', () => {
  const bought = { intent: { kind: 'bender' }, previousPhase: 'purchasing', phase: 'purchased', access: 'unlocked' } as const;
  assert.equal(shouldOpenBenderFormAfterPurchase(bought), true);
  assert.equal(shouldOpenBenderFormAfterPurchase({ ...bought, previousPhase: 'pending' }), true);
  assert.equal(shouldOpenBenderFormAfterPurchase({ ...bought, previousPhase: 'purchased' }), false);
  assert.equal(shouldOpenBenderFormAfterPurchase({ ...bought, phase: 'restored' }), false);
  assert.equal(shouldOpenBenderFormAfterPurchase({ ...bought, phase: 'pending', access: 'locked' }), false);
  assert.equal(shouldOpenBenderFormAfterPurchase({ ...bought, intent: { kind: 'calibration' } }), false);
});
