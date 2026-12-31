import type { ThemeColors } from '../../theme.ts';
import { DIAGRAM_TICK_HALF, estimateTextWidth, type BendDiagram, type DiagramText } from './diagrams.ts';

type Paint = {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  dash?: [number, number];
  round?: boolean;
  fillOpacity?: number;
  strokeOpacity?: number;
};

// All coordinates are logical pixels. Android Canvas and SVG consume the same ordered drawing.
export type DiagramCommand =
  | ({ kind: 'path'; d: string } & Paint)
  | ({ kind: 'rect'; x: number; y: number; width: number; height: number; rx: number } & Paint)
  | ({ kind: 'circle'; cx: number; cy: number; r: number } & Paint)
  | { kind: 'text'; x: number; y: number; text: string; fill: string; size: number; bold: boolean; letterSpacing?: number };

const GRID_STEP = 14;

function gridPath(width: number, height: number) {
  const lines: string[] = [];
  for (let x = GRID_STEP; x < width; x += GRID_STEP) lines.push(`M${x} 0V${height}`);
  for (let y = GRID_STEP; y < height; y += GRID_STEP) lines.push(`M0 ${y}H${width}`);
  return lines.join(' ');
}

export function buildDiagramScene(diagram: BendDiagram, c: ThemeColors, dark: boolean, showGrid: boolean) {
  const items: DiagramCommand[] = [];
  function path(d: string, stroke: string, strokeWidth: number, options?: Paint) {
    items.push({ kind: 'path', d, stroke, strokeWidth, ...options });
  }
  function text(x: number, y: number, value: string, size: number, fill: string, bold = true, letterSpacing?: number) {
    items.push({ kind: 'text', x, y, text: value, size, fill, bold, letterSpacing });
  }
  function pill(x: number, y: number, value: string, size: number, bg = c.diagramBadgeBg,
    stroke = c.diagramBadgeBorder, color = c.diagramBadgeText, bold = true) {
    const width = Math.max(22, estimateTextWidth(value, size) + 10);
    const height = size + 6;
    items.push({ kind: 'rect', x: x - width / 2, y: y - height + 3, width, height, rx: 4,
      fill: bg, stroke, strokeWidth: 0.9 });
    text(x, y, value, size, color, bold);
  }
  function label(item: DiagramText, size: number) {
    const { x, y } = item.point;
    if (item.tone === 'angle') {
      pill(x, y, item.text, size, c.controlAccent, c.controlAccent, c.onControlAccent);
    } else if (item.tone === 'accent') {
      pill(x, y, item.text, size, dark ? '#1E2D3D' : '#FFF7D6', c.accent, dark ? c.accent : c.onControlAccent);
    } else {
      pill(x, y, item.text, size, c.diagramBadgeBg, c.diagramBadgeBorder, c.diagramBadgeText, false);
    }
  }

  if (showGrid) path(gridPath(diagram.width, diagram.height), c.diagramGrid, 0.75);
  for (const obs of diagram.obstacles) {
    const stroke = c.diagramObstacleStroke;
    const fill = c.diagramObstacleFill;
    switch (obs.kind) {
      case 'rect':
        items.push({ kind: 'rect', x: obs.x, y: obs.y, width: obs.width, height: obs.height, rx: 3,
          fill, stroke, strokeWidth: 1.1, dash: [4, 3] });
        if (obs.label) text(obs.x + obs.width / 2, obs.y + obs.height / 2 + 3.5, obs.label, 9.5, c.diagramDimLine, true, 0.6);
        break;
      case 'circle':
        items.push({ ...obs, fill, stroke, strokeWidth: 1.5 },
          { ...obs, r: Math.max(4, obs.r - 3.5), stroke, strokeOpacity: 0.45, strokeWidth: 1 });
        break;
      case 'polygon':
        path(`M${obs.points}Z`, stroke, 1, {
          fill: obs.filled ? fill : undefined, fillOpacity: 0.65, dash: obs.dashed ? [3, 3] : undefined,
        });
        break;
      case 'line':
        path(`M${obs.x1} ${obs.y1}L${obs.x2} ${obs.y2}`, stroke, 1, { dash: obs.dashed ? [4, 3] : undefined });
        break;
    }
  }

  path(diagram.conduitPath, c.diagramConduitStroke, 8, { round: true });
  path(diagram.conduitPath, c.diagramConduitFill, 4.5, { round: true });
  for (const arc of diagram.bendArcs) {
    const stroke = arc.tone === 'primary' ? c.diagramArcPrimary : c.diagramArcSecondary;
    path(arc.d, stroke, 3.2, { round: true, dash: [5, 2.5] });
    items.push({ kind: 'circle', cx: arc.point.x, cy: arc.point.y, r: 5.2, fill: c.diagramCanvas, stroke, strokeWidth: 2.2 });
  }
  for (const { from, to, labelAt, label: value } of diagram.dimensions) {
    path(`M${from.x} ${from.y}L${to.x} ${to.y}`, c.diagramDimLine, 1.1);
    for (const point of [from, to]) {
      items.push({ kind: 'circle', cx: point.x, cy: point.y, r: 2, fill: c.diagramDimLine });
    }
    pill(labelAt.x, labelAt.y, value, 10.5);
  }
  for (const { point, tickDir } of diagram.marks) {
    const dx = tickDir.x * DIAGRAM_TICK_HALF;
    const dy = tickDir.y * DIAGRAM_TICK_HALF;
    path(`M${point.x - dx} ${point.y - dy}L${point.x + dx} ${point.y + dy}`, c.diagramMark, 2, { round: true });
  }
  diagram.angles.forEach(item => label(item, 10.5));
  diagram.notes.forEach(item => label(item, 10));

  const strip = diagram.pipeStrip;
  if (!strip) return items;
  const { pipeStartX: start, pipeEndX: end, pipeY: y } = strip;
  path(`M8 ${strip.dividerY}H${diagram.width - 8}`, c.border, 1, { dash: [4, 3] });
  path(`M${start} ${y - 9}V${y + 9}`, c.diagramDimLine, 1.6);
  text(start, y - 12, strip.zeroLabel, 9.5, c.diagramDimLine);
  path(`M${start} ${y}H${end}`, c.diagramConduitStroke, 6.5);
  path(`M${start + 1} ${y}H${end - 1}`, c.diagramConduitFill, 3.8);
  for (const mark of strip.marks) {
    const { x } = mark;
    const tick = mark.tone === 'mark' ? c.diagramMark : c.diagramArcSecondary;
    path(`M${x} ${y - 10}V${y + 10}`, tick, 2.2, { round: true });
    pill(x, y - 14, mark.label, 9.5, c.diagramBadgeBg, tick, tick);
    if (mark.orientation === 'notch') {
      path(`M${x} ${y + 12}L${x - 4.2} ${y + 17.5}L${x + 4.2} ${y + 17.5}Z`, tick, 1.4);
    } else {
      const up = mark.orientation === 'up';
      const base = y + (up ? 17 : 12.5);
      const tip = y + (up ? 12.5 : 17);
      path(`M${x - 4} ${base}L${x} ${tip}L${x + 4} ${base}`, c.diagramBadgeText, 1.6, { round: true });
    }
    text(x, y + 27, mark.subLabel, 8.5, c.diagramDimLine);
  }
  return items;
}
