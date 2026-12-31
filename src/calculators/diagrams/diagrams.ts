/**
 * v2.0 双视图工程 CAD 标记图解引擎（纯函数）：
 * 输入 = 引擎计算结果 + 容器宽高，输出 = 确定性 SVG 图元坐标。
 *
 * 布局分区（彻底杜绝火柴棍与文字压线）：
 * - 上区（0 .. splitY）：成品工程侧视图 / 3D 等轴测图
 *   - 真实参照物（矩形障碍块 / 圆形横管 / 地面基准线 / 3D 透明线框盒）
 *   - 双壁金属管身（外深描边 + 内灰填充）+ 高亮弯弧段
 *   - 带端点箭头与胶囊底的尺寸标注、角度胶囊与关键提示
 * - 下区（splitY .. height）：平放直管打点下尺条（Flat Pipe Layout Strip）
 *   - 左端标 0" 管口起点
 *   - 等比标出 M1..Mn 红线刻度、卷尺读数与弯管器基准朝向（SHOE UP / ROTATE 180° / ARROW / HOOK / NOTCH）
 */
import { formatTotalInches } from '../../lib/imperial.ts';
import { formatLength } from '../../lib/units.ts';
import type { UnitSystem } from '../../lib/units.ts';

/** 图解内本地化标签（缺省英文，向后兼容既有调用与单测）。 */
export interface DiagramLabels {
  shrink?: string;
  rise?: string;
  roll?: string;
  rotation?: string;
  totalGain?: string;
  obstacle?: string;
  shoeUp?: string;
  rotate180?: string;
  notch?: string;
  arrow?: string;
  hook?: string;
  center?: string;
  stub?: string;
  takeUp?: string;
  mark?: string;
}

function formatDiagramMark(inches: number, unit: UnitSystem): string {
  if (unit === 'fractional') {
    return formatTotalInches(inches);
  }
  return formatLength(inches, unit);
}

/** 标注布局常量（与组件层与测试同源）。 */
export const DIAGRAM_TICK_HALF = 7;
export const DIAGRAM_LABEL_GAP = 16;
export const DIAGRAM_VALUE_GAP = 32;

function fmtAngle(deg: number): string {
  const rounded = Math.round(deg * 100) / 100;
  return `${rounded}°`;
}

export interface DiagramPoint {
  x: number;
  y: number;
}

export interface DiagramMark {
  point: DiagramPoint;
  label: string;
  valueText: string | null;
  tickDir: DiagramPoint;
}

export interface DiagramDimension {
  from: DiagramPoint;
  to: DiagramPoint;
  label: string;
  labelAt: DiagramPoint;
  /** 可选延伸辅助线端点 */
  ext1?: [DiagramPoint, DiagramPoint];
  ext2?: [DiagramPoint, DiagramPoint];
}

export interface DiagramText {
  point: DiagramPoint;
  text: string;
  /** 胶囊样式语义：angle=安全黄强调，note=常规白/深底胶囊 */
  tone?: 'angle' | 'note' | 'accent';
}

export type DiagramObstacle =
  | {
      kind: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      label?: string;
    }
  | {
      kind: 'circle';
      cx: number;
      cy: number;
      r: number;
    }
  | {
      kind: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      dashed?: boolean;
    }
  | {
      kind: 'polygon';
      points: string;
      dashed?: boolean;
      filled?: boolean;
    };

export interface DiagramArcHighlight {
  d: string;
  point: DiagramPoint;
  tone: 'primary' | 'secondary';
}

export interface PipeStripMark {
  x: number;
  label: string;
  subLabel: string;
  orientation: 'up' | 'down' | 'notch';
  tone: 'mark' | 'accent';
}

export interface PipeLayoutStrip {
  dividerY: number;
  pipeY: number;
  pipeStartX: number;
  pipeEndX: number;
  zeroLabel: string;
  marks: PipeStripMark[];
}

export interface BendDiagram {
  width: number;
  height: number;
  /** 成品区与直管区的分隔 Y */
  splitY: number;
  /** 管线中心线 SVG path d */
  conduitPath: string;
  /** 弯弧高亮段与弯点圆环 */
  bendArcs: DiagramArcHighlight[];
  /** 物理参照物（障碍块 / 圆管 / 地面线 / 3D 线框盒） */
  obstacles: DiagramObstacle[];
  /** 成品图弯点标记（向后兼容测试与读数） */
  marks: DiagramMark[];
  dimensions: DiagramDimension[];
  angles: DiagramText[];
  notes: DiagramText[];
  /** 下层平放直管打点下尺条 */
  pipeStrip: PipeLayoutStrip | null;
}

export type DiagramInput = {
  unit: UnitSystem;
  labels?: DiagramLabels;
  /** 可选弯管器基准（arrow | hook），用于在直管打点条给出精确对准符号 */
  datum?: 'arrow' | 'hook';
} & (
  | {
      kind: 'offset';
      height: number;
      thetaDeg: number;
      spacingDisplay: number;
      shrinkDisplay: number;
      mark1Inches?: number;
      mark2Inches?: number;
    }
  | {
      kind: 'stub';
      stubHeight: number;
      markPoint: number;
      /** 可选 take-up（未传时用 stubHeight - markPoint 自动反推） */
      takeUp?: number;
    }
  | {
      kind: 'saddle3';
      height: number;
      sideSpacingDisplay: number;
      thetaDeg: number;
      shrinkDisplay?: number;
    }
  | {
      kind: 'saddle4';
      height: number;
      thetaDeg: number;
      legSpacingDisplay: number;
      flatWidth: number;
    }
  | {
      kind: 'rolling';
      rise: number;
      roll: number;
      trueOffset: number;
      rollAngleDeg: number;
      thetaDeg: number;
      spacingDisplay: number;
      shrinkDisplay: number;
    }
  | {
      kind: 'kicked90';
      kickAngleDeg: number;
      straightLength: number;
      /** 从 M1 到 M2 的展开长度，包含首个 90° 弧长。 */
      mark2Inches: number;
      totalGain: number;
    }
);

function isPositiveFinite(n: number): boolean {
  return Number.isFinite(n) && n > 0;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pt(x: number, y: number): DiagramPoint {
  return { x: r1(x), y: r1(y) };
}

function quadArcPath(
  start: DiagramPoint,
  ctrl: DiagramPoint,
  end: DiagramPoint,
): string {
  return `M ${r1(start.x)} ${r1(start.y)} Q ${r1(ctrl.x)} ${r1(ctrl.y)} ${r1(end.x)} ${r1(end.y)}`;
}

/** 根据起点、顶点、终点生成带平滑圆弧的 SVG Path 及各段弯弧路径。 */
function buildRoundedPolyline(
  pts: DiagramPoint[],
  bendRadiusPx: number,
): { path: string; arcs: Array<{ d: string; vertex: DiagramPoint }> } {
  if (pts.length < 2) {
    return { path: '', arcs: [] };
  }
  const cmds: string[] = [`M ${r1(pts[0].x)} ${r1(pts[0].y)}`];
  const arcs: Array<{ d: string; vertex: DiagramPoint }> = [];

  for (let i = 1; i < pts.length - 1; i += 1) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-3 || l2 < 1e-3) {
      cmds.push(`L ${r1(curr.x)} ${r1(curr.y)}`);
      continue;
    }
    const t = Math.min(bendRadiusPx, l1 * 0.35, l2 * 0.35);
    const pStart = pt(curr.x + (v1x / l1) * t, curr.y + (v1y / l1) * t);
    const pEnd = pt(curr.x + (v2x / l2) * t, curr.y + (v2y / l2) * t);
    cmds.push(`L ${pStart.x} ${pStart.y}`);
    cmds.push(`Q ${r1(curr.x)} ${r1(curr.y)} ${pEnd.x} ${pEnd.y}`);
    arcs.push({ d: quadArcPath(pStart, curr, pEnd), vertex: pt(curr.x, curr.y) });
  }

  const last = pts[pts.length - 1];
  cmds.push(`L ${r1(last.x)} ${r1(last.y)}`);
  return { path: cmds.join(' '), arcs };
}

/**
 * 估算文字宽度（SVG px）。CJK 按 1em、拉丁按 0.6em 估算。
 */
export function estimateTextWidth(text: string, fontSize: number): number {
  let w = 0;
  for (const ch of text) {
    w += /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? fontSize : fontSize * 0.6;
  }
  return w + 2;
}

interface PlacedLabel {
  text: string;
  fontSize: number;
  x: number;
  y: number;
  movable: boolean;
  minY: number;
  maxY: number;
}

function labelBox(l: PlacedLabel): { x0: number; y0: number; x1: number; y1: number } {
  const w = estimateTextWidth(l.text, l.fontSize) + 4;
  return {
    x0: l.x - w / 2,
    y0: l.y - l.fontSize * 0.85,
    x1: l.x + w / 2,
    y1: l.y + l.fontSize * 0.25,
  };
}

/**
 * 轻量标注避让：仅在极窄屏（如 240px）上推开潜在重叠的胶囊文字，并保证严格落在边界内。
 */
function resolveUpperLabels(
  marks: DiagramMark[],
  dimensions: DiagramDimension[],
  angles: DiagramText[],
  notes: DiagramText[],
  viewW: number,
  maxUpperY: number,
): void {
  const labels: PlacedLabel[] = [];
  for (const m of marks) {
    labels.push({
      text: m.label,
      fontSize: 11,
      x: m.point.x + m.tickDir.x * DIAGRAM_LABEL_GAP,
      y: m.point.y + m.tickDir.y * DIAGRAM_LABEL_GAP + 3,
      movable: false,
      minY: 12,
      maxY: maxUpperY - 4,
    });
    if (m.valueText) {
      labels.push({
        text: m.valueText,
        fontSize: 11,
        x: m.point.x + m.tickDir.x * DIAGRAM_VALUE_GAP,
        y: m.point.y + m.tickDir.y * DIAGRAM_VALUE_GAP + 3,
        movable: false,
        minY: 12,
        maxY: maxUpperY - 4,
      });
    }
  }
  const dimStart = labels.length;
  for (const d of dimensions) {
    labels.push({
      text: d.label,
      fontSize: 11,
      x: d.labelAt.x,
      y: d.labelAt.y,
      movable: true,
      minY: 13,
      maxY: maxUpperY - 4,
    });
  }
  const angleStart = labels.length;
  for (const a of angles) {
    labels.push({
      text: a.text,
      fontSize: 11,
      x: a.point.x,
      y: a.point.y,
      movable: true,
      minY: 13,
      maxY: maxUpperY - 4,
    });
  }
  const noteStart = labels.length;
  for (const n of notes) {
    labels.push({
      text: n.text,
      fontSize: 11,
      x: n.point.x,
      y: n.point.y,
      movable: true,
      minY: 13,
      maxY: maxUpperY - 4,
    });
  }

  const clampLabel = (l: PlacedLabel) => {
    const halfW = estimateTextWidth(l.text, l.fontSize) / 2 + 4;
    l.x = clamp(l.x, halfW, Math.max(halfW, viewW - halfW));
    l.y = clamp(l.y, l.minY, l.maxY);
    // 避让右上角 BendGuide 放大图标（top: 6, right: 6, 28×28；预留 [viewW-42, 0, viewW, 38]）
    if (l.y - l.fontSize * 0.85 < 38 && l.x + halfW > viewW - 42) {
      l.x = Math.max(halfW, viewW - 42 - halfW);
    }
  };
  for (const l of labels) {
    if (l.movable) clampLabel(l);
  }

  for (let iter = 0; iter < 50; iter += 1) {
    let moved = false;
    for (let i = 0; i < labels.length; i += 1) {
      for (let j = i + 1; j < labels.length; j += 1) {
        const a = labels[i];
        const b = labels[j];
        if (!a.movable && !b.movable) continue;
        const ba = labelBox(a);
        const bb = labelBox(b);
        const ox = Math.min(ba.x1, bb.x1) - Math.max(ba.x0, bb.x0);
        const oy = Math.min(ba.y1, bb.y1) - Math.max(ba.y0, bb.y0);
        if (ox <= 0.5 || oy <= 0.5) continue;
        const acx = (ba.x0 + ba.x1) / 2;
        const bcx = (bb.x0 + bb.x1) / 2;
        const acy = (ba.y0 + ba.y1) / 2;
        const bcy = (bb.y0 + bb.y1) / 2;
        let dx = 0;
        let dy = 0;
        if (oy <= ox) {
          dy = acy <= bcy ? -(oy + 2) : oy + 2;
        } else {
          dx = acx <= bcx ? -(ox + 2) : ox + 2;
        }
        if (a.movable && b.movable) {
          a.x += dx / 2;
          a.y += dy / 2;
          b.x -= dx / 2;
          b.y -= dy / 2;
          clampLabel(a);
          clampLabel(b);
        } else if (a.movable) {
          a.x += dx;
          a.y += dy;
          clampLabel(a);
        } else {
          b.x -= dx;
          b.y -= dy;
          clampLabel(b);
        }
        moved = true;
      }
    }
    if (!moved) break;
  }

  dimensions.forEach((d, i) => {
    d.labelAt = pt(labels[dimStart + i].x, labels[dimStart + i].y);
  });
  angles.forEach((a, i) => {
    a.point = pt(labels[angleStart + i].x, labels[angleStart + i].y);
  });
  notes.forEach((n, i) => {
    n.point = pt(labels[noteStart + i].x, labels[noteStart + i].y);
  });
}

function buildPipeStrip(
  viewW: number,
  viewH: number,
  splitY: number,
  items: Array<{
    frac: number;
    label: string;
    subLabel: string;
    orientation: 'up' | 'down' | 'notch';
    tone: 'mark' | 'accent';
  }>,
  unit: UnitSystem = 'fractional',
): PipeLayoutStrip | null {
  if (viewH - splitY < 46) {
    return null;
  }
  const startX = Math.max(24, viewW * 0.08);
  const endX = viewW - Math.max(18, viewW * 0.06);
  const usableW = Math.max(80, endX - startX);
  const stripH = viewH - splitY;
  const pipeY = r1(splitY + stripH * 0.48);

  // 保证多标记水平最小间距，避免文字碰撞
  const rawXs = items.map((item) => startX + usableW * clamp(item.frac, 0.14, 0.88));
  const minGap = items.length >= 4 ? usableW * 0.2 : usableW * 0.24;
  for (let i = 1; i < rawXs.length; i += 1) {
    if (rawXs[i] - rawXs[i - 1] < minGap) {
      rawXs[i] = Math.min(endX - 18, rawXs[i - 1] + minGap);
    }
  }

  return {
    dividerY: r1(splitY),
    pipeY,
    pipeStartX: r1(startX),
    pipeEndX: r1(endX),
    zeroLabel: unit === 'metric' ? '0 mm' : '0"',
    marks: items.map((item, i) => ({
      x: r1(rawXs[i]),
      label: item.label,
      subLabel: item.subLabel,
      orientation: item.orientation,
      tone: item.tone,
    })),
  };
}

// ---------- 1. Offset Bend ----------

function buildOffsetDiagram(
  input: Extract<DiagramInput, { kind: 'offset' }>,
  viewW: number,
  viewH: number,
): BendDiagram | null {
  const { height, thetaDeg, spacingDisplay, shrinkDisplay, unit, labels, mark1Inches, mark2Inches } = input;
  if (!isPositiveFinite(height) || !isPositiveFinite(spacingDisplay)) return null;
  if (!Number.isFinite(thetaDeg) || thetaDeg <= 0 || thetaDeg >= 90) return null;
  if (!Number.isFinite(shrinkDisplay) || shrinkDisplay < 0) return null;

  const hasStrip = viewH >= 150;
  const splitY = hasStrip ? r1(viewH * 0.65) : viewH;
  const topY = 20;
  const botY = splitY - 14;
  const upperH = botY - topY;

  const yLow = r1(topY + upperH * 0.78);
  const yHigh = r1(topY + upperH * 0.28);
  const risePx = yLow - yHigh;

  // 根据角度反映视觉斜度（限制在清爽可读的水平跨度内）
  const rad = (thetaDeg * Math.PI) / 180;
  const rawRun = risePx / Math.tan(rad);
  const runPx = clamp(rawRun, viewW * 0.14, viewW * 0.32);

  const p0 = pt(viewW * 0.08, yLow);
  const m1 = pt(viewW * 0.34, yLow);
  const m2 = pt(m1.x + runPx, yHigh);
  const pEnd = pt(viewW * 0.91, yHigh);

  const { path, arcs } = buildRoundedPolyline([p0, m1, m2, pEnd], 14);
  const bendArcs: DiagramArcHighlight[] = arcs.map((a, idx) => ({
    d: a.d,
    point: a.vertex,
    tone: idx === 0 ? 'primary' : 'secondary',
  }));

  // 障碍物矩形：紧贴第二弯下方右侧
  const obsX = r1(Math.min(m2.x + 14, viewW * 0.62));
  const obsW = r1(Math.max(46, pEnd.x - obsX - 4));
  const obsY = r1(yHigh + 5);
  const obsH = r1(Math.max(22, yLow - obsY + 4));
  const obsLabel = labels?.obstacle ?? 'OBSTACLE';
  const obstacles: DiagramObstacle[] = [
    { kind: 'rect', x: obsX, y: obsY, width: obsW, height: obsH, label: obsW >= 58 ? obsLabel : undefined },
  ];

  // 斜段距离标注线（平行于 M1->M2 向左上偏移）
  const dx = m2.x - m1.x;
  const dy = m2.y - m1.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = dy / len; // 指向左上法线（SVG y 向下，dy<0 → nx<0）
  const ny = -dx / len; // ny<0 向上
  const dimOff = 15;
  const dimFrom = pt(m1.x + nx * dimOff, m1.y + ny * dimOff);
  const dimTo = pt(m2.x + nx * dimOff, m2.y + ny * dimOff);
  const spacingText = formatLength(spacingDisplay, unit);

  // 障碍高度垂直尺寸线（放在障碍物左侧紧挨处）
  const riseDimX = r1(obsX - 10);
  const riseLabel = `${labels?.rise ?? 'Rise'} ${formatLength(height, unit)}`;
  const dimensions: DiagramDimension[] = [
    {
      from: dimFrom,
      to: dimTo,
      label: spacingText,
      labelAt: pt((dimFrom.x + dimTo.x) / 2 + nx * 8, (dimFrom.y + dimTo.y) / 2 + ny * 8),
    },
  ];
  // 障碍高度辅助尺寸线（仅在空间充裕时加障碍竖线）
  if (obsX - m1.x > 42) {
    obstacles.push({
      kind: 'line',
      x1: riseDimX,
      y1: yHigh + 3,
      x2: riseDimX,
      y2: yLow + 3,
    });
  }

  const hasTapeMarks = isPositiveFinite(mark1Inches ?? NaN) && isPositiveFinite(mark2Inches ?? NaN);
  const m1Text = hasTapeMarks ? `M1 ${formatDiagramMark(mark1Inches!, unit)}` : 'M1';
  const m2Text = hasTapeMarks ? `M2 ${formatDiagramMark(mark2Inches!, unit)}` : 'M2';

  const marks: DiagramMark[] = [
    { point: m1, label: m1Text, valueText: null, tickDir: { x: 0, y: 1 } },
    { point: m2, label: m2Text, valueText: null, tickDir: { x: 0, y: -1 } },
  ];

  const shrinkText = `${labels?.shrink ?? 'shrink'} ${formatLength(shrinkDisplay, unit)}`;
  const angles: DiagramText[] = [
    { point: pt(Math.max(30, m1.x - 32), yLow - 13), text: fmtAngle(thetaDeg), tone: 'angle' },
  ];
  const notes: DiagramText[] = [
    { point: pt(Math.min(viewW - 48, obsX + obsW * 0.5), Math.max(14, yHigh - 17)), text: shrinkText, tone: 'note' },
  ];
  if (obsX - m1.x > 52) {
    notes.push({
      point: pt(Math.max(46, Math.min(riseDimX - 30, (m1.x + riseDimX) / 2)), (yHigh + yLow) / 2 + 12),
      text: riseLabel,
      tone: 'note',
    });
  }

  resolveUpperLabels(marks, dimensions, angles, notes, viewW, splitY);

  const shoeUp = labels?.shoeUp ?? 'SHOE UP';
  const rotate180 = labels?.rotate180 ?? 'ROTATE 180°';
  const pipeStrip = hasStrip
    ? buildPipeStrip(viewW, viewH, splitY, [
        {
          frac: 0.34,
          label: hasTapeMarks ? `M1 ${formatDiagramMark(mark1Inches!, unit)}` : 'M1',
          subLabel: shoeUp,
          orientation: 'up',
          tone: 'mark',
        },
        {
          frac: 0.68,
          label: hasTapeMarks ? `M2 ${formatDiagramMark(mark2Inches!, unit)}` : `M2 +${spacingText}`,
          subLabel: rotate180,
          orientation: 'down',
          tone: 'accent',
        },
      ], unit)
    : null;

  return {
    width: viewW,
    height: viewH,
    splitY,
    conduitPath: path,
    bendArcs,
    obstacles,
    marks,
    dimensions,
    angles,
    notes,
    pipeStrip,
  };
}

// ---------- 2. 90° Stub-Up (真正 L 型 90° 弯管，彻底告别火柴棍!) ----------

function buildStubDiagram(
  input: Extract<DiagramInput, { kind: 'stub' }>,
  viewW: number,
  viewH: number,
): BendDiagram | null {
  const { stubHeight, markPoint, unit, labels, datum } = input;
  if (!isPositiveFinite(stubHeight) || !isPositiveFinite(markPoint)) return null;
  if (markPoint >= stubHeight) return null;

  const takeUp = input.takeUp ?? Math.max(0.1, stubHeight - markPoint);
  const hasStrip = viewH >= 150;
  const splitY = hasStrip ? r1(viewH * 0.66) : viewH;

  const baseY = r1(splitY - 22);
  const topY = r1(20);
  const stubPx = Math.max(36, baseY - topY);

  // L 型弯管：左侧水平管进入 → 圆润 90° 弯弧 → 右侧垂直上翘至顶部
  const startX = r1(viewW * 0.15);
  const cornerX = r1(viewW * 0.67);
  const arcR = r1(clamp(stubPx * 0.42, 22, 42));
  const markX = r1(cornerX - arcR);

  const pStart = pt(startX, baseY);
  const pCorner = pt(cornerX, baseY);
  const pTop = pt(cornerX, topY);
  const { path, arcs } = buildRoundedPolyline([pStart, pCorner, pTop], arcR);

  const bendArcs: DiagramArcHighlight[] = arcs.map((a) => ({
    d: a.d,
    point: pt(markX, baseY),
    tone: 'secondary',
  }));

  // 地面水平参考线 + 背墙垂直虚线
  const obstacles: DiagramObstacle[] = [
    { kind: 'line', x1: startX - 10, y1: baseY + 6, x2: cornerX + 22, y2: baseY + 6, dashed: true },
    { kind: 'line', x1: cornerX + 6, y1: topY - 4, x2: cornerX + 6, y2: baseY + 6, dashed: true },
  ];

  // 尺寸线：右侧竖直标 Stub 总高；底部水平标 Mark 位置
  const stubDimX = r1(Math.min(viewW - 38, cornerX + 26));
  const stubLabel = formatLength(stubHeight, unit);
  const markValText = formatLength(markPoint, unit);
  const takeUpText = `${labels?.takeUp ?? 'Take-up'} ${formatLength(takeUp, unit)}`;

  const marks: DiagramMark[] = [
    {
      point: pt(markX, baseY),
      label: 'M1',
      valueText: markValText,
      tickDir: { x: 0, y: -1 },
    },
  ];

  const dimensions: DiagramDimension[] = [
    {
      from: pt(stubDimX, baseY + 4),
      to: pt(stubDimX, topY),
      label: stubLabel,
      labelAt: pt(stubDimX, (baseY + topY) / 2 + 4),
    },
  ];

  const angles: DiagramText[] = [
    { point: pt(cornerX - arcR * 0.78, baseY - arcR * 0.78), text: '90°', tone: 'angle' },
  ];
  const notes: DiagramText[] = [
    { point: pt(startX + (markX - startX) * 0.45, topY + 12), text: takeUpText, tone: 'note' },
  ];

  resolveUpperLabels(marks, dimensions, angles, notes, viewW, splitY);

  const datumText = datum === 'hook' ? (labels?.hook ?? 'HOOK') : (labels?.arrow ?? 'ARROW');
  const markFrac = clamp(markPoint / stubHeight, 0.28, 0.78);
  const pipeStrip = hasStrip
    ? buildPipeStrip(viewW, viewH, splitY, [
        {
          frac: markFrac,
          label: `${labels?.mark ?? 'Mark'} ${markValText}`,
          subLabel: datumText,
          orientation: 'up',
          tone: 'mark',
        },
      ], unit)
    : null;

  return {
    width: viewW,
    height: viewH,
    splitY,
    conduitPath: path,
    bendArcs,
    obstacles,
    marks,
    dimensions,
    angles,
    notes,
    pipeStrip,
  };
}

// ---------- 3. 3-Point Saddle ----------

function buildSaddle3Diagram(
  input: Extract<DiagramInput, { kind: 'saddle3' }>,
  viewW: number,
  viewH: number,
): BendDiagram | null {
  const { height, sideSpacingDisplay, thetaDeg, unit, labels, datum } = input;
  if (!isPositiveFinite(height) || !isPositiveFinite(sideSpacingDisplay)) return null;
  if (!Number.isFinite(thetaDeg) || thetaDeg <= 0 || thetaDeg >= 90) return null;

  const hasStrip = viewH >= 150;
  const splitY = hasStrip ? r1(viewH * 0.65) : viewH;
  const cx = r1(viewW / 2);
  const baseY = r1(splitY - 18);
  const peakY = r1(Math.max(26, splitY * 0.25));
  const halfSpan = r1(clamp(viewW * 0.26, 52, 110));

  const pL0 = pt(viewW * 0.06, baseY);
  const m1 = pt(cx - halfSpan, baseY);
  const m2 = pt(cx, peakY);
  const m3 = pt(cx + halfSpan, baseY);
  const pR0 = pt(viewW * 0.94, baseY);

  const { path, arcs } = buildRoundedPolyline([pL0, m1, m2, m3, pR0], 13);
  const bendArcs: DiagramArcHighlight[] = arcs.map((a, idx) => ({
    d: a.d,
    point: a.vertex,
    tone: idx === 1 ? 'secondary' : 'primary',
  }));

  // 中央圆形障碍管
  const obsR = r1(clamp((baseY - peakY) * 0.36, 10, 22));
  const obsCy = r1(baseY - obsR + 2);
  const obstacles: DiagramObstacle[] = [
    { kind: 'circle', cx, cy: obsCy, r: obsR },
    { kind: 'line', x1: cx, y1: peakY - 4, x2: cx, y2: baseY + 4, dashed: true },
  ];

  const sideText = formatLength(sideSpacingDisplay, unit);
  const marks: DiagramMark[] = [
    { point: m1, label: 'M1', valueText: null, tickDir: { x: 0, y: -1 } },
    { point: m2, label: 'M2', valueText: null, tickDir: { x: 0, y: -1 } },
    { point: m3, label: 'M3', valueText: null, tickDir: { x: 0, y: -1 } },
  ];

  // 左/右两侧间距标注在斜段上方略外侧，避免与下方圆管碰撞
  const dimensions: DiagramDimension[] = [
    {
      from: pt(m1.x, baseY + 9),
      to: pt(cx - obsR - 3, baseY + 9),
      label: sideText,
      labelAt: pt((m1.x + cx) / 2 - 12, (baseY + peakY) / 2 - 11),
    },
    {
      from: pt(cx + obsR + 3, baseY + 9),
      to: pt(m3.x, baseY + 9),
      label: sideText,
      labelAt: pt((m3.x + cx) / 2 + 12, (baseY + peakY) / 2 - 11),
    },
  ];

  const sideAng = fmtAngle(thetaDeg / 2);
  const angles: DiagramText[] = [
    { point: pt(Math.max(24, m1.x - 24), baseY - 12), text: sideAng, tone: 'angle' },
    { point: pt(cx + 32, peakY + 2), text: fmtAngle(thetaDeg), tone: 'angle' },
    { point: pt(Math.min(viewW - 24, m3.x + 24), baseY - 12), text: sideAng, tone: 'angle' },
  ];

  const notes: DiagramText[] = [];
  if (input.shrinkDisplay !== undefined && input.shrinkDisplay > 0) {
    notes.push({
      point: pt(viewW * 0.2, peakY + 2),
      text: `${labels?.shrink ?? 'shrink'} ${formatLength(input.shrinkDisplay, unit)}`,
      tone: 'note',
    });
  }

  resolveUpperLabels(marks, dimensions, angles, notes, viewW, splitY);

  const datumText = datum === 'hook' ? (labels?.hook ?? 'HOOK') : (labels?.arrow ?? 'ARROW');
  const notchText = labels?.notch ?? 'NOTCH';
  const pipeStrip = hasStrip
    ? buildPipeStrip(viewW, viewH, splitY, [
        { frac: 0.22, label: `M1 −${sideText}`, subLabel: datumText, orientation: 'up', tone: 'mark' },
        { frac: 0.52, label: `M2 (${labels?.center ?? 'CENTER'})`, subLabel: notchText, orientation: 'notch', tone: 'accent' },
        { frac: 0.82, label: `M3 +${sideText}`, subLabel: datumText, orientation: 'up', tone: 'mark' },
      ], unit)
    : null;

  return {
    width: viewW,
    height: viewH,
    splitY,
    conduitPath: path,
    bendArcs,
    obstacles,
    marks,
    dimensions,
    angles,
    notes,
    pipeStrip,
  };
}

// ---------- 4. 4-Point Saddle ----------

function buildSaddle4Diagram(
  input: Extract<DiagramInput, { kind: 'saddle4' }>,
  viewW: number,
  viewH: number,
): BendDiagram | null {
  const { height, thetaDeg, legSpacingDisplay, flatWidth, unit, labels, datum } = input;
  if (!isPositiveFinite(height) || !isPositiveFinite(legSpacingDisplay) || !isPositiveFinite(flatWidth)) {
    return null;
  }
  if (!Number.isFinite(thetaDeg) || thetaDeg <= 0 || thetaDeg >= 90) return null;

  const hasStrip = viewH >= 150;
  const splitY = hasStrip ? r1(viewH * 0.65) : viewH;
  const cx = r1(viewW / 2);
  const baseY = r1(splitY - 16);
  const topY = r1(Math.max(28, splitY * 0.30));

  const flatPx = r1(clamp(viewW * 0.26, 50, 108));
  const legPx = r1(clamp(viewW * 0.16, 32, 68));

  const m2 = pt(cx - flatPx / 2, topY);
  const m3 = pt(cx + flatPx / 2, topY);
  const m1 = pt(m2.x - legPx, baseY);
  const m4 = pt(m3.x + legPx, baseY);
  const pL0 = pt(Math.max(12, m1.x - 24), baseY);
  const pR0 = pt(Math.min(viewW - 12, m4.x + 24), baseY);

  const { path, arcs } = buildRoundedPolyline([pL0, m1, m2, m3, m4, pR0], 11);
  const bendArcs: DiagramArcHighlight[] = arcs.map((a, idx) => ({
    d: a.d,
    point: a.vertex,
    tone: idx === 1 || idx === 2 ? 'secondary' : 'primary',
  }));

  // 宽障碍矩形块
  const obsY = r1(topY + 6);
  const obsH = r1(Math.max(20, baseY - obsY + 4));
  const obstacles: DiagramObstacle[] = [
    {
      kind: 'rect',
      x: r1(m2.x + 2),
      y: obsY,
      width: r1(flatPx - 4),
      height: obsH,
      label: flatPx >= 64 ? (labels?.obstacle ?? 'OBSTACLE') : undefined,
    },
  ];

  const legText = formatLength(legSpacingDisplay, unit);
  const flatText = formatLength(flatWidth, unit);
  const marks: DiagramMark[] = [
    { point: m1, label: 'M1', valueText: null, tickDir: { x: 0, y: 1 } },
    { point: m2, label: 'M2', valueText: null, tickDir: { x: 0, y: -1 } },
    { point: m3, label: 'M3', valueText: null, tickDir: { x: 0, y: -1 } },
    { point: m4, label: 'M4', valueText: null, tickDir: { x: 0, y: 1 } },
  ];

  const dimensions: DiagramDimension[] = [
    {
      from: pt(m1.x - 6, baseY - 6),
      to: pt(m2.x - 6, topY - 6),
      label: legText,
      labelAt: pt((m1.x + m2.x) / 2 - 18, (baseY + topY) / 2 - 4),
    },
    {
      from: pt(m2.x, topY - 12),
      to: pt(m3.x, topY - 12),
      label: flatText,
      labelAt: pt(cx, topY - 15),
    },
    {
      from: pt(m3.x + 6, topY - 6),
      to: pt(m4.x + 6, baseY - 6),
      label: legText,
      labelAt: pt((m3.x + m4.x) / 2 + 18, (baseY + topY) / 2 - 4),
    },
  ];

  const angText = fmtAngle(thetaDeg);
  const angles: DiagramText[] = [
    { point: pt(Math.max(20, m1.x - 20), baseY - 12), text: angText, tone: 'angle' },
    { point: pt(Math.min(viewW - 20, m4.x + 20), baseY - 12), text: angText, tone: 'angle' },
  ];
  const notes: DiagramText[] = [];

  resolveUpperLabels(marks, dimensions, angles, notes, viewW, splitY);

  const datumText = datum === 'hook' ? (labels?.hook ?? 'HOOK') : (labels?.arrow ?? 'ARROW');
  const pipeStrip = hasStrip
    ? buildPipeStrip(viewW, viewH, splitY, [
        { frac: 0.16, label: 'M1', subLabel: datumText, orientation: 'up', tone: 'mark' },
        { frac: 0.38, label: `M2 +${legText}`, subLabel: '180°', orientation: 'down', tone: 'accent' },
        { frac: 0.62, label: `M3 +${flatText}`, subLabel: '180°', orientation: 'down', tone: 'accent' },
        { frac: 0.86, label: `M4 +${legText}`, subLabel: datumText, orientation: 'up', tone: 'mark' },
      ], unit)
    : null;

  return {
    width: viewW,
    height: viewH,
    splitY,
    conduitPath: path,
    bendArcs,
    obstacles,
    marks,
    dimensions,
    angles,
    notes,
    pipeStrip,
  };
}

// ---------- 5. Rolling Offset (3D 等轴测透明长方体!) ----------

function buildRollingDiagram(
  input: Extract<DiagramInput, { kind: 'rolling' }>,
  viewW: number,
  viewH: number,
): BendDiagram | null {
  const { rise, roll, trueOffset, rollAngleDeg, thetaDeg, spacingDisplay, shrinkDisplay, unit, labels } = input;
  if (!isPositiveFinite(rise) || !isPositiveFinite(roll) || !isPositiveFinite(trueOffset)) return null;
  if (!Number.isFinite(rollAngleDeg) || !Number.isFinite(thetaDeg) || thetaDeg <= 0 || thetaDeg >= 90) {
    return null;
  }

  const hasStrip = viewH >= 150;
  const splitY = hasStrip ? r1(viewH * 0.65) : viewH;
  const cx = viewW * 0.5;
  const boxW = clamp(viewW * 0.28, 66, 120);
  const boxH = clamp(splitY * 0.42, 34, 62);
  const isoDx = clamp(boxW * 0.36, 20, 42);
  const isoDy = clamp(boxH * 0.34, 12, 22);

  // 前下左角 fBL（靠近 M1）→ 后上右角 bTR（靠近 M2）构成 3D 长方体
  const fBL = pt(cx - boxW * 0.55, splitY - 18);
  const fBR = pt(fBL.x + boxW, fBL.y);
  const fTL = pt(fBL.x, fBL.y - boxH);
  const fTR = pt(fBR.x, fBR.y - boxH);
  const bBL = pt(fBL.x + isoDx, fBL.y - isoDy);
  const bBR = pt(fBR.x + isoDx, fBR.y - isoDy);
  const bTL = pt(fTL.x + isoDx, fTL.y - isoDy);
  const bTR = pt(fTR.x + isoDx, fTR.y - isoDy);

  const pStart = pt(Math.max(14, fBL.x - 34), fBL.y);
  const m1 = fBL;
  const m2 = bTR;
  const pEnd = pt(Math.min(viewW - 14, bTR.x + 34), bTR.y);

  const { path, arcs } = buildRoundedPolyline([pStart, m1, m2, pEnd], 11);
  const bendArcs: DiagramArcHighlight[] = arcs.map((a, idx) => ({
    d: a.d,
    point: a.vertex,
    tone: idx === 0 ? 'primary' : 'secondary',
  }));

  // 3D 线框盒（底面浅填充 + 前后棱线）
  const poly = (list: DiagramPoint[]) => list.map((p) => `${p.x},${p.y}`).join(' ');
  const obstacles: DiagramObstacle[] = [
    { kind: 'polygon', points: poly([fBL, fBR, bBR, bBL]), filled: true, dashed: true },
    { kind: 'polygon', points: poly([fTL, fTR, fBR, fBL]), dashed: false },
    { kind: 'polygon', points: poly([bTL, bTR, bBR, bBL]), dashed: true },
    { kind: 'line', x1: fTL.x, y1: fTL.y, x2: bTL.x, y2: bTL.y },
    { kind: 'line', x1: fTR.x, y1: fTR.y, x2: bTR.x, y2: bTR.y },
    { kind: 'line', x1: fBR.x, y1: fBR.y, x2: bBR.x, y2: bBR.y },
  ];

  const spacingText = formatLength(spacingDisplay, unit);
  const marks: DiagramMark[] = [
    { point: m1, label: 'M1', valueText: null, tickDir: { x: 0, y: 1 } },
    { point: m2, label: 'M2', valueText: null, tickDir: { x: 0, y: -1 } },
  ];

  const dimensions: DiagramDimension[] = [
    {
      from: pt(m1.x - 5, m1.y - 8),
      to: pt(m2.x - 5, m2.y - 8),
      label: spacingText,
      labelAt: pt((m1.x + m2.x) / 2 - 26, (m1.y + m2.y) / 2 - 12),
    },
  ];

  const angles: DiagramText[] = [
    { point: pt(Math.max(24, m1.x - 24), m1.y - 12), text: fmtAngle(thetaDeg), tone: 'angle' },
  ];

  const riseLabel = labels?.rise ?? 'rise';
  const rollLabel = labels?.roll ?? 'roll';
  const rotationLabel = labels?.rotation ?? 'Rotation';
  const notes: DiagramText[] = [
    {
      point: pt(Math.min(viewW - 44, bBR.x + 28), (bTR.y + bBR.y) / 2 + 4),
      text: `${riseLabel} ${formatLength(rise, unit)}`,
      tone: 'note',
    },
    {
      point: pt((fBL.x + fBR.x) / 2 + 12, fBL.y + 12),
      text: `${rollLabel} ${formatLength(roll, unit)}`,
      tone: 'note',
    },
    {
      point: pt(viewW * 0.18, 16),
      text: `${rotationLabel} ${rollAngleDeg.toFixed(1)}°`,
      tone: 'accent',
    },
  ];

  resolveUpperLabels(marks, dimensions, angles, notes, viewW, splitY);

  const shoeUp = labels?.shoeUp ?? 'SHOE UP';
  const rotate180 = labels?.rotate180 ?? 'ROTATE 180°';
  const pipeStrip = hasStrip
    ? buildPipeStrip(viewW, viewH, splitY, [
        { frac: 0.30, label: 'M1', subLabel: `${shoeUp} · ${rollAngleDeg.toFixed(0)}°`, orientation: 'up', tone: 'mark' },
        { frac: 0.72, label: `M2 +${spacingText}`, subLabel: rotate180, orientation: 'down', tone: 'accent' },
      ], unit)
    : null;

  return {
    width: viewW,
    height: viewH,
    splitY,
    conduitPath: path,
    bendArcs,
    obstacles,
    marks,
    dimensions,
    angles,
    notes,
    pipeStrip,
  };
}

// ---------- 6. Kicked 90° ----------

function buildKicked90Diagram(
  input: Extract<DiagramInput, { kind: 'kicked90' }>,
  viewW: number,
  viewH: number,
): BendDiagram | null {
  const { kickAngleDeg, straightLength, mark2Inches, totalGain, unit, labels, datum } = input;
  if (!Number.isFinite(kickAngleDeg) || kickAngleDeg <= 0 || kickAngleDeg >= 90) return null;
  if (!isPositiveFinite(mark2Inches)) return null;
  if (!isPositiveFinite(straightLength) || !Number.isFinite(totalGain) || totalGain < 0) return null;

  const hasStrip = viewH >= 150;
  const splitY = hasStrip ? r1(viewH * 0.65) : viewH;

  const baseY = r1(splitY - 18);
  const midX = r1(viewW * 0.44);
  const kickY = r1(Math.max(36, splitY * 0.36));
  const startX = r1(viewW * 0.14);

  const kickRad = (kickAngleDeg * Math.PI) / 180;
  const tailLen = clamp(splitY * 0.28, 26, 46);
  const pEnd = pt(
    Math.min(viewW - 22, midX + Math.sin(kickRad) * tailLen + 14),
    Math.max(16, kickY - Math.cos(kickRad) * tailLen),
  );

  const pStart = pt(startX, baseY);
  const m1 = pt(midX, baseY);
  const m2 = pt(midX, kickY);

  const { path, arcs } = buildRoundedPolyline([pStart, m1, m2, pEnd], 14);
  const bendArcs: DiagramArcHighlight[] = arcs.map((a, idx) => ({
    d: a.d,
    point: a.vertex,
    tone: idx === 0 ? 'primary' : 'secondary',
  }));

  const obstacles: DiagramObstacle[] = [
    { kind: 'line', x1: startX - 8, y1: baseY + 6, x2: midX + 26, y2: baseY + 6, dashed: true },
    { kind: 'line', x1: midX, y1: 14, x2: midX, y2: kickY, dashed: true },
  ];

  const straightText = formatLength(straightLength, unit);
  const gainText = `${labels?.totalGain ?? 'Total gain'} ${formatLength(totalGain, unit)}`;

  const marks: DiagramMark[] = [
    { point: m1, label: 'M1', valueText: null, tickDir: { x: 1, y: 0 } },
    { point: m2, label: 'M2', valueText: null, tickDir: { x: -1, y: 0 } },
  ];

  const dimX = r1(midX - 30);
  const dimensions: DiagramDimension[] = [
    {
      from: pt(dimX, baseY),
      to: pt(dimX, kickY),
      label: straightText,
      labelAt: pt(dimX - 22, (baseY + kickY) / 2 + 2),
    },
  ];

  const angles: DiagramText[] = [
    { point: pt(midX - 24, baseY - 12), text: '90°', tone: 'angle' },
    { point: pt(Math.min(viewW - 28, midX + 34), Math.max(18, kickY - 12)), text: fmtAngle(kickAngleDeg), tone: 'angle' },
  ];
  const notes: DiagramText[] = [
    { point: pt(Math.min(viewW - 56, viewW * 0.78), (baseY + kickY) / 2 + 6), text: gainText, tone: 'note' },
  ];

  resolveUpperLabels(marks, dimensions, angles, notes, viewW, splitY);

  const datumText = datum === 'hook' ? (labels?.hook ?? 'HOOK') : (labels?.arrow ?? 'ARROW');
  const pipeStrip = hasStrip
    ? buildPipeStrip(viewW, viewH, splitY, [
        { frac: 0.28, label: 'M1 (90°)', subLabel: datumText, orientation: 'up', tone: 'mark' },
        { frac: 0.72, label: `M2 +${formatLength(mark2Inches, unit)}`, subLabel: `${fmtAngle(kickAngleDeg)}`, orientation: 'up', tone: 'accent' },
      ], unit)
    : null;

  return {
    width: viewW,
    height: viewH,
    splitY,
    conduitPath: path,
    bendArcs,
    obstacles,
    marks,
    dimensions,
    angles,
    notes,
    pipeStrip,
  };
}

// ---------- 入口 ----------

export function buildBendDiagram(
  input: DiagramInput,
  viewWidth: number,
  viewHeight: number,
): BendDiagram | null {
  if (
    !Number.isFinite(viewWidth) ||
    !Number.isFinite(viewHeight) ||
    viewWidth < 180 ||
    viewHeight < 100
  ) {
    return null;
  }

  switch (input.kind) {
    case 'offset':
      return buildOffsetDiagram(input, viewWidth, viewHeight);
    case 'stub':
      return buildStubDiagram(input, viewWidth, viewHeight);
    case 'saddle3':
      return buildSaddle3Diagram(input, viewWidth, viewHeight);
    case 'saddle4':
      return buildSaddle4Diagram(input, viewWidth, viewHeight);
    case 'rolling':
      return buildRollingDiagram(input, viewWidth, viewHeight);
    case 'kicked90':
      return buildKicked90Diagram(input, viewWidth, viewHeight);
  }
}
