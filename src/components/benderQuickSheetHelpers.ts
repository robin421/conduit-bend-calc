/**
 * Active Bender Setup Bottom Sheet 纯逻辑：
 * - 从预设表按材质（EMT | Rigid）提取可选管径与匹配型号；
 * - 生成顶栏胶囊极简名（如 `Ideal 3/4" EMT`），避免冗长型号撑破 390px 顶栏。
 */

import { BENDER_SPECS, type BenderSpec } from '../constants.ts';
import { matchesConduitType, type BenderProfile, type ConduitType } from '../lib/profile.ts';

export const TRADE_SIZE_ORDER: readonly string[] = [
  '1/2"',
  '3/4"',
  '1"',
  '1-1/4"',
  '1-1/2"',
  '2"',
];

/** 从 `3/4" EMT` / `1-1/4" Rigid` 提取管径 `3/4"` / `1-1/4"`。 */
export function extractTradeSize(conduit: string): string | null {
  const match = conduit.trim().match(/^(\d+(?:-\d+\/\d+)?|\d+\/\d+)"/);
  return match ? `${match[1]}"` : null;
}

/** 根据当前规格推断材质（EMT 优先，Rigid/IMC 归为 Rigid）。 */
export function conduitTypeFromSpec(spec: BenderSpec): ConduitType {
  return matchesConduitType(spec.conduit, 'Rigid') ? 'Rigid' : 'EMT';
}

/** 某材质下预设表支持的管径列表（按标准工地顺序去重）。 */
export function listTradeSizesForMaterial(material: ConduitType): string[] {
  const found = new Set<string>();
  for (const spec of BENDER_SPECS) {
    if (!matchesConduitType(spec.conduit, material)) {
      continue;
    }
    const size = extractTradeSize(spec.conduit);
    if (size) {
      found.add(size);
    }
  }
  return TRADE_SIZE_ORDER.filter((size) => found.has(size));
}

/** 某材质 + 管径下匹配的预设弯管器列表；若该管径为空则回退该材质全部预设。 */
export function filterPresetSpecs(
  material: ConduitType,
  tradeSize: string | null,
): BenderSpec[] {
  const byMaterial = BENDER_SPECS.filter((spec) =>
    matchesConduitType(spec.conduit, material),
  );
  if (!tradeSize) {
    return byMaterial;
  }
  const exact = byMaterial.filter(
    (spec) => extractTradeSize(spec.conduit) === tradeSize,
  );
  return exact.length > 0 ? exact : byMaterial;
}

/** 顶栏弯管器胶囊极简文案（如 `Ideal 3/4" EMT`、`Greenlee 1" Rigid`、或用户自定义名）。 */
export function formatCompactBenderLabel(spec: BenderSpec): string {
  if (spec.brand === 'Custom') {
    return spec.customName?.trim() || spec.conduit;
  }
  return `${spec.brand} ${spec.conduit}`;
}

/** 按品牌 / 型号 / 管径 / 名称关键字检索预设弯管器（大小写不敏感，多词 AND 匹配）。 */
export function searchPresetSpecs(
  query: string,
  material?: ConduitType,
): BenderSpec[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);
  const pool = material
    ? BENDER_SPECS.filter((spec) => matchesConduitType(spec.conduit, material))
    : [...BENDER_SPECS];
  if (tokens.length === 0) {
    return pool;
  }
  return pool.filter((spec) => {
    const haystack = `${spec.brand} ${spec.model} ${spec.conduit}`.toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

/** 按名称 / 品牌 / 型号 / 管径检索用户自定义或已校准档案。 */
export function searchUserProfiles(
  profiles: readonly BenderProfile[],
  query: string,
): BenderProfile[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);
  if (tokens.length === 0) {
    return [...profiles];
  }
  return profiles.filter((profile) => {
    const haystack =
      `${profile.name} ${profile.brand} ${profile.model} ${profile.conduitSize} ${profile.conduitType}`.toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

/** 快捷标签：Standard 显示 `Brand Size Type`，Custom/Calibrated 显示档案名。 */
export function formatCompactProfileLabel(profile: BenderProfile): string {
  if (profile.source !== 'standard') {
    return profile.name;
  }
  const conduit = `${profile.conduitSize} ${profile.conduitType}`.trim();
  return `${profile.brand} ${conduit}`.trim();
}
