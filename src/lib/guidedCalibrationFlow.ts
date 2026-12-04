/**
 * Guided Calibration 步骤流纯逻辑（P0 收尾 C）。
 *
 * 现场向导：一步一屏，用户只做可现场测量的动作，不接触 R / take-up 等工程参数。
 *   Step 1 管端 12" 做标记 → Step 2 箭头对准标记弯 90° →
 *   Step 3 输入成品 stub 高度 S → 自动算 Actual Deduct = S − 12" →
 *   Step 4 完成 + 命名 + 保存（R/take-up 只写入 profile，不展示）。
 *
 * 纯 TypeScript（只依赖 calibration / profile 纯函数），可被 node --test 直接 import。
 */

import { calibrateFromTestBend } from '../calculators/calibration/calibration.ts';
import type { GuidedCalibrationResult } from '../calculators/calibration/calibration.ts';
import { formatTotalInches } from './imperial.ts';
import type { BenderProfile } from './profile.ts';
import { withCalibration } from './profile.ts';
import { inchesToMm, mmToInches, type UnitSystem } from './units.ts';

/** 试弯固定标记距离（英寸）：管端 12" 处做标记。 */
export const TEST_BEND_MARK = 12;

/** 向导步骤（一步一屏）。 */
export type GuidedStep = 1 | 2 | 3 | 4;

export const GUIDED_STEPS: readonly GuidedStep[] = [1, 2, 3, 4];
export const FIRST_GUIDED_STEP: GuidedStep = 1;
export const LAST_GUIDED_STEP: GuidedStep = 4;
/** 输入 stub 高度的步骤（唯一需要数值输入的步骤）。 */
export const MEASURE_STEP: GuidedStep = 3;

export function isGuidedStep(value: number): value is GuidedStep {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

/** 下一步（末步保持）——供 [下一步] 与 Android 返回键反向使用。 */
export function nextGuidedStep(step: GuidedStep): GuidedStep {
  return (step < LAST_GUIDED_STEP ? step + 1 : LAST_GUIDED_STEP) as GuidedStep;
}

/** 上一步（首步保持）。 */
export function prevGuidedStep(step: GuidedStep): GuidedStep {
  return (step > FIRST_GUIDED_STEP ? step - 1 : FIRST_GUIDED_STEP) as GuidedStep;
}

/** 进度：当前是第几步 / 共几步（从 1 开始）。 */
export function guidedStepProgress(step: GuidedStep): { current: number; total: number } {
  return { current: GUIDED_STEPS.indexOf(step) + 1, total: GUIDED_STEPS.length };
}

/**
 * Step 3 纯计算：由成品 stub 高度 S 反推 Actual Deduct = S − 12"。
 * 界面只用 `measuredStubInches` 与 `actualDeduct`；`estimatedRadius` 仅写入 profile。
 * 输入非法（含 S ≤ 12"）返回 null，不抛异常。
 */
export function computeGuidedCalibration(
  measuredStubInches: number | null,
  base: BenderProfile,
): GuidedCalibrationResult | null {
  if (measuredStubInches === null) {
    return null;
  }
  const nominalDeduct = base.nominalDeduct ?? base.takeUp;
  return calibrateFromTestBend(
    TEST_BEND_MARK,
    measuredStubInches,
    base.bendRadius,
    nominalDeduct,
  );
}

/**
 * 能否从当前步骤前进到下一步。
 * Step 3 需要有效实测值（S > 12" 且反推 deduct 为正）；末步不能再前进。
 */
export function canAdvanceGuidedStep(
  step: GuidedStep,
  measuredStubInches: number | null,
  base: BenderProfile,
): boolean {
  if (step === LAST_GUIDED_STEP) {
    return false;
  }
  if (step === MEASURE_STEP) {
    return computeGuidedCalibration(measuredStubInches, base) !== null;
  }
  return true;
}

/**
 * 由完成页的名称 + 反推结果组装 calibrated 档案。
 * 名称为空或结果缺失返回 null，不抛异常。
 */
export function buildGuidedProfile(
  base: BenderProfile,
  name: string,
  result: GuidedCalibrationResult | null,
  now: number,
): BenderProfile | null {
  const trimmed = name.trim();
  if (trimmed === '' || result === null) {
    return null;
  }
  return withCalibration(base, {
    name: trimmed,
    actualDeduct: result.actualDeduct,
    bendRadius: result.estimatedRadius,
    calibrationDate: now,
  });
}

/**
 * 标准弯管器在 12" 标记弯 90° 后的预期成品高度 S = 12" + nominalDeduct。
 * 例：1/2" EMT (takeUp 5") → 17"；3/4" EMT (6") → 18"；1" EMT (8") → 20"。
 */
export function expectedGuidedStubInches(base: BenderProfile): number {
  const nominalDeduct = base.nominalDeduct ?? base.takeUp;
  return TEST_BEND_MARK + nominalDeduct;
}

export interface GuidedStubPreset {
  /** 按钮上显示的卷尺读数（总英寸或整数 mm，例如 `17-1/4"` / `437 mm`）。 */
  label: string;
  /** 回填给 ImperialInput 的合法文本（例如 `17 1/4` / `17.25` / `437`）。 */
  inputText: string;
  /** 对应的精确英寸数，始终 > TEST_BEND_MARK。 */
  inches: number;
}

/**
 * Step 3 常见实测读数快捷选项：围绕预期成品高度 S 给出 -1/4" / 0 / +1/4" / +3/8"
 * （公制围绕取整 mm 给出 -5 / 0 / +5 / +10 mm），便于戴手套一键点选并直观提示合理量程。
 */
export function guidedStubReadingPresets(
  base: BenderProfile,
  unit: UnitSystem,
): GuidedStubPreset[] {
  const expected = expectedGuidedStubInches(base);
  if (unit === 'metric') {
    const baseMm = Math.round(inchesToMm(expected));
    const minMm = Math.ceil(inchesToMm(TEST_BEND_MARK)) + 1;
    const deltas = [-5, 0, 5, 10];
    return deltas
      .map((delta) => baseMm + delta)
      .filter((mm) => mm >= minMm)
      .map((mm) => ({
        label: `${mm} mm`,
        inputText: String(mm),
        inches: mmToInches(mm),
      }));
  }

  const deltas = [-0.25, 0, 0.25, 0.375];
  return deltas
    .map((delta) => Math.round((expected + delta) * 1000) / 1000)
    .filter((inches) => inches > TEST_BEND_MARK)
    .map((inches) => {
      if (unit === 'decimal') {
        const text = String(inches);
        return { label: `${text}"`, inputText: text, inches };
      }
      const label = formatTotalInches(inches);
      const inputText = label.replace(/"$/, '').replace('-', ' ');
      return { label, inputText, inches };
    });
}

export type GuidedStubInputDiagnosis = 'empty' | 'invalid' | 'too_short' | 'valid';

/** Step 3 实测输入诊断：用于区分空态、格式非法与 S ≤ 12"（常见误填 take-up）并给出明确提示。 */
export function diagnoseGuidedStubInput(
  text: string,
  parsedInches: number | null,
): GuidedStubInputDiagnosis {
  if (text.trim() === '') {
    return 'empty';
  }
  if (parsedInches === null || !Number.isFinite(parsedInches) || parsedInches <= 0) {
    return 'invalid';
  }
  if (parsedInches <= TEST_BEND_MARK) {
    return 'too_short';
  }
  return 'valid';
}

export type { GuidedCalibrationResult };
