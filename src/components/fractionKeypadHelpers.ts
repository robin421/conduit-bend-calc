/**
 * 自定义大按键数字 + 1/16" 分数键盘纯逻辑（可单测）：
 * - 分数模式（fractional）：整英寸字符串 + 0..15 的 16 分之几分子，2 下点出 `4-3/8"`，永远不手敲分母；
 * - 小数/公制/角度模式：单串数字输入 + 快捷步进。
 */

import { parseLength, type UnitSystem } from '../lib/units.ts';

export interface FractionDraft {
  whole: string;
  /** 0..15，代表 sixteenths/16 */
  sixteenths: number;
}

export const EIGHTHS_CHIPS: ReadonlyArray<{ label: string; sixteenths: number }> = [
  { label: '1/8', sixteenths: 2 },
  { label: '1/4', sixteenths: 4 },
  { label: '3/8', sixteenths: 6 },
  { label: '1/2', sixteenths: 8 },
  { label: '5/8', sixteenths: 10 },
  { label: '3/4', sixteenths: 12 },
  { label: '7/8', sixteenths: 14 },
];

export const ODD_SIXTEENTHS_CHIPS: ReadonlyArray<{ label: string; sixteenths: number }> = [
  { label: '1/16', sixteenths: 1 },
  { label: '3/16', sixteenths: 3 },
  { label: '5/16', sixteenths: 5 },
  { label: '7/16', sixteenths: 7 },
  { label: '9/16', sixteenths: 9 },
  { label: '11/16', sixteenths: 11 },
  { label: '13/16', sixteenths: 13 },
  { label: '15/16', sixteenths: 15 },
];

function gcd(a: number, b: number): number {
  let x = a;
  let y = b;
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export function formatSixteenthsLabel(sixteenths: number): string {
  const s = ((Math.round(sixteenths) % 16) + 16) % 16;
  if (s === 0) return '';
  const g = gcd(s, 16);
  return `${s / g}/${16 / g}`;
}

/** 文本 → 分数草稿（兼容 `6"`, `4 3/8"`, `4-3/8"`, `1' 2-1/4"`）。 */
export function parseToFractionDraft(text: string): FractionDraft {
  const inches = parseLength(text, 'fractional');
  if (inches === null || !Number.isFinite(inches) || inches <= 0) {
    return { whole: '', sixteenths: 0 };
  }
  const totalSixteenths = Math.round(inches * 16);
  const whole = Math.floor(totalSixteenths / 16);
  const rem = totalSixteenths % 16;
  return {
    whole: whole > 0 ? String(whole) : '',
    sixteenths: rem,
  };
}

/** 分数草稿 → 规范文本（如 `6"`, `4-3/8"`, `3/8"`, 空串）。 */
export function fractionDraftToText(draft: FractionDraft): string {
  const wholeNum = draft.whole ? Number(draft.whole) : 0;
  const frac = formatSixteenthsLabel(draft.sixteenths);
  if (wholeNum > 0 && frac) {
    return `${wholeNum}-${frac}"`;
  }
  if (wholeNum > 0) {
    return `${wholeNum}"`;
  }
  if (frac) {
    return `${frac}"`;
  }
  return '';
}

/** 分数草稿 → 英寸浮点值（空或 <=0 返回 null）。 */
export function fractionDraftToInches(draft: FractionDraft): number | null {
  const wholeNum = draft.whole ? Number(draft.whole) : 0;
  const total = wholeNum + draft.sixteenths / 16;
  return Number.isFinite(total) && total > 0 ? total : null;
}

/** 追加一位数字到整数部分（上限 4 位防止异常极大值）。 */
export function appendFractionDigit(draft: FractionDraft, digit: string): FractionDraft {
  if (!/^[0-9]$/.test(digit)) return draft;
  if (draft.whole === '' && digit === '0') {
    return draft;
  }
  if (draft.whole.length >= 4) {
    return draft;
  }
  return { ...draft, whole: `${draft.whole}${digit}` };
}

/** 退格：优先清除分数，再删除整数末位。 */
export function backspaceFractionDraft(draft: FractionDraft): FractionDraft {
  if (draft.sixteenths > 0) {
    return { ...draft, sixteenths: 0 };
  }
  if (draft.whole.length > 0) {
    return { ...draft, whole: draft.whole.slice(0, -1) };
  }
  return draft;
}

/** 步进增减（按 deltaSixteenths，如 ±4 = ±1/4"；最低钳到 1/16" 或 0）。 */
export function nudgeFractionDraft(
  draft: FractionDraft,
  deltaSixteenths: number,
): FractionDraft {
  const wholeNum = draft.whole ? Number(draft.whole) : 0;
  const current = wholeNum * 16 + draft.sixteenths;
  const next = Math.max(0, Math.min(9999 * 16, current + deltaSixteenths));
  const nextWhole = Math.floor(next / 16);
  const nextRem = next % 16;
  return {
    whole: nextWhole > 0 ? String(nextWhole) : '',
    sixteenths: nextRem,
  };
}

/** 统一按当前单位步进长度文本（供主界面 `−` / `+` 按钮使用）。 */
export function stepMeasurementText(
  value: string,
  unit: UnitSystem,
  direction: -1 | 1,
): string {
  if (unit === 'fractional') {
    const draft = parseToFractionDraft(value);
    const next = nudgeFractionDraft(draft, direction * 4); // ±1/4"
    return fractionDraftToText(next);
  }
  if (unit === 'metric') {
    const inches = parseLength(value, 'metric');
    const mm = inches !== null ? Math.round(inches * 25.4) : 0;
    const nextMm = Math.max(0, mm + direction * 10);
    return nextMm > 0 ? String(nextMm) : '';
  }
  // decimal inches
  const inches = parseLength(value, 'decimal') ?? 0;
  const nextIn = Math.max(0, Math.round((inches + direction * 0.5) * 100) / 100);
  return nextIn > 0 ? `${nextIn}` : '';
}
