import { OFFSET_ANGLES, type BenderSpec, type OffsetAngle } from '../../constants.ts';
import { offsetFeasibility, type FeasibilityResult, type FeasibilityStatus } from '../feasibility/feasibility.ts';
import { applyCalibrationOffset } from '../../lib/profile.ts';
import type { UnitSystem } from '../../lib/units.ts';
import { calculateOffset, calculateOffsetMarks } from './offset.ts';

export type OffsetRunStatus = 'unchecked' | 'feasible' | 'impossible';

export interface OffsetComparisonRow {
  angle: OffsetAngle;
  spacingInches: number;
  shrinkInches: number;
  /** 包含已填写的障碍距离检查与两弯间直段检查。 */
  status: FeasibilityStatus;
  runStatus: OffsetRunStatus;
  feasibility: FeasibilityResult;
}

export interface OffsetComparison {
  rows: OffsetComparisonRow[];
  current: OffsetComparisonRow | null;
  alternative: OffsetComparisonRow | null;
}

export interface OffsetComparisonInput {
  heightInches: number | null;
  angle: OffsetAngle;
  spec: BenderSpec;
  calibrationOffset: number;
  obstacleInches: number | null;
  unit?: UnitSystem;
}

/**
 * 使用与单角度页面一致的几何检查和校准间距。障碍距离为空时仅检查弯间直段。
 * 候选按预设列表逐档搜索，同档先检查较大角度。紧张和不可行的行不作为免费候选。
 */
export function buildOffsetComparison(input: OffsetComparisonInput): OffsetComparison {
  const { heightInches, angle, spec, obstacleInches, unit } = input;
  const empty: OffsetComparison = { rows: [], current: null, alternative: null };
  if (heightInches === null || !Number.isFinite(heightInches) || heightInches <= 0 ||
      !Number.isFinite(spec.centerlineRadius) || spec.centerlineRadius <= 0 ||
      (obstacleInches !== null && (!Number.isFinite(obstacleInches) || obstacleInches <= 0))) return empty;
  const index = OFFSET_ANGLES.indexOf(angle);
  if (index < 0) return empty;
  const rows: OffsetComparisonRow[] = [];
  for (const candidate of OFFSET_ANGLES) {
    const result = calculateOffset(heightInches, candidate, spec.centerlineRadius);
    if (!result) continue;
    const spacingInches = applyCalibrationOffset(result.distanceBetweenBends, input);
    if (!Number.isFinite(spacingInches) || spacingInches <= 0) continue;
    const feasibility = offsetFeasibility(result.geometry.vertexSpacing, candidate, spec, unit);
    const marks = obstacleInches === null ? null : calculateOffsetMarks(obstacleInches, spacingInches, result.shrink);
    const runStatus: OffsetRunStatus = obstacleInches === null ? 'unchecked' : !marks || marks.insufficientRun ? 'impossible' : 'feasible';
    const status = runStatus === 'impossible' ? 'impossible' : feasibility.status;
    rows.push({ angle: candidate, spacingInches, shrinkInches: result.shrink, status, runStatus, feasibility });
  }
  const current = rows.find(row => row.angle === angle) ?? null;
  if (!current) return { rows, current, alternative: null };
  for (let distance = 1; distance < OFFSET_ANGLES.length; distance++) {
    for (const candidateIndex of [index + distance, index - distance]) {
      const candidateAngle = OFFSET_ANGLES[candidateIndex];
      const candidate = rows.find(row => row.angle === candidateAngle && row.status === 'feasible');
      if (candidate) return { rows, current, alternative: candidate };
    }
  }
  return { rows, current, alternative: null };
}
