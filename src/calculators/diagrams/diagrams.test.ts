import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatImperial } from '../../lib/imperial.ts';
import { formatLength } from '../../lib/units.ts';
import { calculateKicked90 } from '../kicked90/kicked90.ts';
import type { BendDiagram, DiagramInput } from './diagrams.ts';
import {
  buildBendDiagram,
  estimateTextWidth,
} from './diagrams.ts';

const W = 380;
const H = 210;

function approx(actual: number, expected: number, eps = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `expected ${actual} ≈ ${expected}`,
  );
}

/** 所有上区与直管区几何点必须落在 viewBox 内 */
function assertInside(d: BendDiagram): void {
  const pts = [
    ...d.marks.map((m) => m.point),
    ...d.dimensions.flatMap((x) => [x.from, x.to, x.labelAt]),
    ...d.angles.map((a) => a.point),
    ...d.notes.map((n) => n.point),
  ];
  for (const p of pts) {
    assert.ok(p.x >= -1e-9 && p.x <= d.width + 1e-9, `x=${p.x} inside [0,${d.width}]`);
    assert.ok(p.y >= -1e-9 && p.y <= d.height + 1e-9, `y=${p.y} inside [0,${d.height}]`);
  }
  if (d.pipeStrip) {
    assert.ok(d.pipeStrip.pipeY > d.pipeStrip.dividerY);
    assert.ok(d.pipeStrip.pipeY < d.height);
    for (const pm of d.pipeStrip.marks) {
      assert.ok(pm.x >= d.pipeStrip.pipeStartX && pm.x <= d.pipeStrip.pipeEndX);
    }
  }
}

/** tick 方向必须是单位向量 */
function assertTickUnit(d: BendDiagram): void {
  for (const m of d.marks) {
    approx(Math.hypot(m.tickDir.x, m.tickDir.y), 1);
  }
}

test('offset：双视图含矩形障碍物、弯弧高亮、12" 间距、shrink 与 0" 直管打点条', () => {
  const input: DiagramInput = {
    unit: 'fractional',
    kind: 'offset',
    height: 6,
    thetaDeg: 30,
    spacingDisplay: 12,
    shrinkDisplay: 1.5,
  };
  const d = buildBendDiagram(input, W, H);
  assert.ok(d);
  assert.equal(d.marks.length, 2);
  assert.equal(d.marks[0].label, 'M1');
  assert.equal(d.marks[1].label, 'M2');
  assert.ok(d.marks[1].point.x > d.marks[0].point.x);
  assert.ok(d.marks[1].point.y < d.marks[0].point.y);
  assert.equal(d.bendArcs.length, 2);
  assert.ok(d.obstacles.some((o) => o.kind === 'rect'));
  assert.equal(d.dimensions[0].label, formatImperial(12));
  assert.deepEqual(d.angles.map((a) => a.text), ['30°']);
  assert.ok(d.notes.some((n) => n.text.includes('shrink') && n.text.includes(formatImperial(1.5))));
  assert.ok(d.conduitPath.startsWith('M') && d.conduitPath.includes('Q'));
  assert.ok(d.pipeStrip);
  assert.equal(d.pipeStrip.zeroLabel, '0"');
  assert.equal(d.pipeStrip.marks.length, 2);
  assert.equal(d.pipeStrip.marks[0].orientation, 'up');
  assert.equal(d.pipeStrip.marks[1].orientation, 'down');
  assertInside(d);
  assertTickUnit(d);
});

test('stub：L 型 90° 弯管（含弯弧与参考线），不再是竖直火柴棍', () => {
  const d = buildBendDiagram(
    { unit: 'fractional', kind: 'stub', stubHeight: 12, markPoint: 7, takeUp: 5, datum: 'arrow' },
    W,
    H,
  );
  assert.ok(d);
  assert.equal(d.marks.length, 1);
  assert.equal(d.marks[0].label, 'M1');
  assert.equal(d.marks[0].valueText, formatImperial(7));
  assert.equal(d.bendArcs.length, 1);
  assert.ok(d.conduitPath.includes('Q'), 'L 型 90° 弯必须含 Q 弯弧段');
  assert.equal(d.dimensions[0].label, formatImperial(12));
  assert.deepEqual(d.angles.map((a) => a.text), ['90°']);
  assert.ok(d.notes.some((n) => n.text.includes('Take-up') && n.text.includes(formatImperial(5))));
  assert.ok(d.pipeStrip);
  assert.equal(d.pipeStrip.marks[0].subLabel, 'ARROW');
  assertInside(d);
  assertTickUnit(d);
});

test('saddle3：含圆形障碍管、三处 mark、两侧一半角度与中心 Notch 提示', () => {
  const d = buildBendDiagram(
    { unit: 'fractional', kind: 'saddle3', height: 4, sideSpacingDisplay: 10, thetaDeg: 45, shrinkDisplay: 0.75 },
    W,
    H,
  );
  assert.ok(d);
  assert.equal(d.marks.length, 3);
  assert.deepEqual(d.marks.map((m) => m.label), ['M1', 'M2', 'M3']);
  assert.deepEqual(d.angles.map((a) => a.text), ['22.5°', '45°', '22.5°']);
  assert.ok(d.obstacles.some((o) => o.kind === 'circle'));
  assert.equal(d.bendArcs.length, 3);
  assert.equal(d.dimensions.length, 2);
  for (const dim of d.dimensions) {
    assert.equal(dim.label, formatImperial(10));
  }
  const ys = d.marks.map((m) => m.point.y);
  assert.ok(ys[1] < ys[0] && ys[1] < ys[2]);
  assert.ok(d.pipeStrip);
  assert.equal(d.pipeStrip.marks.length, 3);
  assert.equal(d.pipeStrip.marks[1].orientation, 'notch');
  assertInside(d);
  assertTickUnit(d);
});

test('saddle3：角度随所选中心角变化', () => {
  const d = buildBendDiagram(
    { unit: 'fractional', kind: 'saddle3', height: 6, sideSpacingDisplay: 12, thetaDeg: 30 },
    W,
    H,
  );
  assert.ok(d);
  assert.deepEqual(d.angles.map((a) => a.text), ['15°', '30°', '15°']);
  assertInside(d);
});

test('saddle4：含宽障碍矩形、四处 mark 与三段尺寸', () => {
  const d = buildBendDiagram(
    {
      unit: 'fractional',
      kind: 'saddle4',
      height: 6,
      thetaDeg: 30,
      legSpacingDisplay: 12,
      flatWidth: 8,
    },
    W,
    H,
  );
  assert.ok(d);
  assert.equal(d.marks.length, 4);
  assert.deepEqual(d.marks.map((m) => m.label), ['M1', 'M2', 'M3', 'M4']);
  assert.ok(d.obstacles.some((o) => o.kind === 'rect'));
  assert.equal(d.dimensions.length, 3);
  assert.equal(d.dimensions[0].label, formatImperial(12));
  assert.equal(d.dimensions[1].label, formatImperial(8));
  assert.equal(d.dimensions[2].label, formatImperial(12));
  assert.ok(d.pipeStrip);
  assert.equal(d.pipeStrip.marks.length, 4);
  assertInside(d);
  assertTickUnit(d);
});

test('rolling：3D 透明线框长方体 + rise / roll / Rotation 标注', () => {
  const d = buildBendDiagram(
    {
      unit: 'fractional',
      kind: 'rolling',
      rise: 6,
      roll: 8,
      trueOffset: 10,
      rollAngleDeg: 53.13,
      thetaDeg: 30,
      spacingDisplay: 20,
      shrinkDisplay: 2.5,
    },
    W,
    H,
  );
  assert.ok(d);
  assert.equal(d.marks.length, 2);
  assert.ok(d.obstacles.some((o) => o.kind === 'polygon'));
  assert.equal(d.dimensions[0].label, formatImperial(20));
  assert.ok(d.notes.some((n) => n.text.includes(formatImperial(6))));
  assert.ok(d.notes.some((n) => n.text.includes(formatImperial(8))));
  assert.ok(d.notes.some((n) => n.text.includes('53.1°')));
  assertInside(d);
  assertTickUnit(d);
});

test('kicked90：两处弯弧、90°/kick 角度、直段与 Total gain', () => {
  const d = buildBendDiagram(
    { unit: 'fractional', kind: 'kicked90', kickAngleDeg: 15, straightLength: 10, mark2Inches: 16.75, totalGain: 2.5 },
    W,
    H,
  );
  assert.ok(d);
  assert.equal(d.marks.length, 2);
  assert.equal(d.bendArcs.length, 2);
  assert.deepEqual(d.angles.map((a) => a.text), ['90°', '15°']);
  assert.equal(d.dimensions[0].label, formatImperial(10));
  assert.ok(d.notes.some((n) => n.text.includes(formatImperial(2.5))));
  assert.ok(d.marks[1].point.y < d.marks[0].point.y);
  assertInside(d);
  assertTickUnit(d);
});

test('kicked90：上图标直段，下尺 M2 与结果卡共用引擎展开长', () => {
  const result = calculateKicked90(15, 250 / 25.4, 4.3125);
  assert.ok(result);
  const mark2Inches = result.marks[1].developedInches;
  for (const unit of ['metric', 'fractional', 'decimal'] as const) {
    const input: DiagramInput = { kind: 'kicked90', unit, kickAngleDeg: result.kickAngleDeg,
      straightLength: result.straightLength, mark2Inches, totalGain: result.totalGain };
    for (const height of [150, 210, 290]) {
      const d = buildBendDiagram(input, 338, height);
      assert.ok(d?.pipeStrip);
      assert.equal(d.dimensions[0].label, formatLength(result.straightLength, unit));
      assert.equal(d.pipeStrip.marks[1].label, `M2 +${formatLength(mark2Inches, unit)}`);
      assert.notEqual(d.pipeStrip.marks[1].label, `M2 +${d.dimensions[0].label}`);
    }
    assert.equal(buildBendDiagram({ ...input, mark2Inches: NaN }, W, H), null);
  }
});

test('metric：所有长度标注输出 mm，不含英寸符号', () => {
  const dOffset = buildBendDiagram(
    { unit: 'metric', kind: 'offset', height: 6, thetaDeg: 30, spacingDisplay: 12, shrinkDisplay: 1.5 },
    W,
    H,
  );
  assert.ok(dOffset);
  assert.match(dOffset.dimensions[0].label, /mm$/);
  assert.ok(!dOffset.dimensions[0].label.includes('"'));
  assert.ok(dOffset.notes.some((n) => n.text.includes('mm') && !n.text.includes('"')));

  const dStub = buildBendDiagram(
    { unit: 'metric', kind: 'stub', stubHeight: 12, markPoint: 7 },
    W,
    H,
  );
  assert.ok(dStub);
  assert.ok(dStub.marks[0].valueText?.includes('mm'));
  assert.ok(dStub.dimensions[0].label.includes('mm'));

  const dKick = buildBendDiagram(
    { unit: 'metric', kind: 'kicked90', kickAngleDeg: 15, straightLength: 10, mark2Inches: 16.75, totalGain: 2.5 },
    W,
    H,
  );
  assert.ok(dKick);
  assert.ok(dKick.notes.some((n) => n.text.includes('Total gain') && n.text.includes('mm')));
  assert.equal(dOffset.pipeStrip?.zeroLabel, '0 mm');
  assert.equal(dStub.pipeStrip?.zeroLabel, '0 mm');
  assert.equal(dKick.pipeStrip?.zeroLabel, '0 mm');
});

test('offset 公制图解：shrink 避开右上角放大图标区，rise 不覆盖 OBSTACLE 中心', () => {
  const vw = 340;
  const d = buildBendDiagram(
    {
      unit: 'metric',
      kind: 'offset',
      height: 150 / 25.4,
      thetaDeg: 30,
      spacingDisplay: 300 / 25.4,
      shrinkDisplay: 37.5 / 25.4,
    },
    vw,
    208,
  );
  assert.ok(d);
  assert.equal(d.pipeStrip?.zeroLabel, '0 mm');

  const shrinkNote = d.notes.find((n) => n.text.includes('shrink'));
  assert.ok(shrinkNote, 'should have shrink note');
  const shrinkHalfW = estimateTextWidth(shrinkNote.text, 11) / 2 + 4;
  if (shrinkNote.point.y - 11 * 0.85 < 38) {
    assert.ok(
      shrinkNote.point.x + shrinkHalfW <= vw - 41,
      `shrink note right edge ${shrinkNote.point.x + shrinkHalfW} must clear expand btn (${vw - 42})`,
    );
  }

  const obs = d.obstacles.find((o) => o.kind === 'rect');
  const riseNote = d.notes.find((n) => n.text.includes('Rise'));
  assert.ok(obs && obs.kind === 'rect');
  assert.ok(riseNote);
  const obsCenterX = obs.x + obs.width / 2;
  const riseHalfW = estimateTextWidth(riseNote.text, 11) / 2 + 4;
  assert.ok(
    riseNote.point.x + riseHalfW < obsCenterX,
    `rise note right edge ${riseNote.point.x + riseHalfW} should stay left of OBSTACLE center ${obsCenterX}`,
  );
});

test('多语言 labels：西语图解不含硬编码英文 shrink / Rotation / Total gain / SHOE UP', () => {
  const esLabels = {
    shrink: 'contracción',
    rise: 'subida',
    roll: 'desvío',
    rotation: 'Rotación',
    totalGain: 'Ganancia total',
    obstacle: 'OBSTÁCULO',
    shoeUp: 'ZAPATA ARRIBA',
    rotate180: 'GIRAR 180°',
  };
  const dOffset = buildBendDiagram(
    {
      unit: 'fractional',
      kind: 'offset',
      height: 6,
      thetaDeg: 30,
      spacingDisplay: 12,
      shrinkDisplay: 1.5,
      mark1Inches: 25.5,
      mark2Inches: 37.5,
      labels: esLabels,
    },
    W,
    H,
  );
  assert.ok(dOffset);
  assert.equal(dOffset.marks[0].label, 'M1 25-1/2"');
  assert.equal(dOffset.marks[1].label, 'M2 37-1/2"');
  assert.ok(dOffset.notes.some((n) => n.text.includes('contracción')));
  assert.ok(!dOffset.notes.some((n) => n.text.includes('shrink')));
  assert.equal(dOffset.pipeStrip?.marks[0].subLabel, 'ZAPATA ARRIBA');
  assert.equal(dOffset.pipeStrip?.marks[1].subLabel, 'GIRAR 180°');

  const dRolling = buildBendDiagram(
    {
      unit: 'fractional',
      kind: 'rolling',
      rise: 6,
      roll: 8,
      trueOffset: 10,
      rollAngleDeg: 53.13,
      thetaDeg: 30,
      spacingDisplay: 20,
      shrinkDisplay: 2.5,
      labels: esLabels,
    },
    W,
    H,
  );
  assert.ok(dRolling);
  assert.ok(dRolling.notes.some((n) => n.text.includes('subida')));
  assert.ok(dRolling.notes.some((n) => n.text.includes('desvío')));
  assert.ok(dRolling.notes.some((n) => n.text.includes('Rotación')));

  const dKick = buildBendDiagram(
    {
      unit: 'fractional',
      kind: 'kicked90',
      kickAngleDeg: 15,
      straightLength: 10,
      mark2Inches: 16.75,
      totalGain: 2.5,
      labels: esLabels,
    },
    W,
    H,
  );
  assert.ok(dKick);
  assert.ok(dKick.notes.some((n) => n.text.includes('Ganancia total')));
});

test('非法输入返回 null，不抛异常', () => {
  const bad: DiagramInput[] = [
    { unit: 'fractional', kind: 'offset', height: 0, thetaDeg: 30, spacingDisplay: 12, shrinkDisplay: 1 },
    { unit: 'fractional', kind: 'offset', height: 6, thetaDeg: 0, spacingDisplay: 12, shrinkDisplay: 1 },
    { unit: 'fractional', kind: 'offset', height: NaN, thetaDeg: 30, spacingDisplay: 12, shrinkDisplay: 1 },
    { unit: 'fractional', kind: 'stub', stubHeight: 12, markPoint: 12 },
    { unit: 'fractional', kind: 'stub', stubHeight: -5, markPoint: 2 },
    { unit: 'fractional', kind: 'saddle3', height: 4, sideSpacingDisplay: -1, thetaDeg: 30 },
    { unit: 'fractional', kind: 'saddle4', height: 6, thetaDeg: 30, legSpacingDisplay: 12, flatWidth: 0 },
    {
      unit: 'fractional',
      kind: 'rolling',
      rise: 6,
      roll: 0,
      trueOffset: 6,
      rollAngleDeg: 0,
      thetaDeg: 30,
      spacingDisplay: 12,
      shrinkDisplay: 1,
    },
    { unit: 'fractional', kind: 'kicked90', kickAngleDeg: 95, straightLength: 10, mark2Inches: 16.75, totalGain: 2 },
    { unit: 'fractional', kind: 'kicked90', kickAngleDeg: 15, straightLength: 10, mark2Inches: 16.75, totalGain: -1 },
  ];
  for (const input of bad) {
    assert.equal(buildBendDiagram(input, W, H), null, JSON.stringify(input));
  }
  const good: DiagramInput = {
    unit: 'fractional',
    kind: 'offset',
    height: 6,
    thetaDeg: 30,
    spacingDisplay: 12,
    shrinkDisplay: 1.5,
  };
  assert.equal(buildBendDiagram(good, 100, H), null);
  assert.equal(buildBendDiagram(good, W, 0), null);
  assert.equal(buildBendDiagram(good, NaN, H), null);
});

test('标注避让：六种弯法 × 常规/窄宽度，胶囊文字包围盒互不重叠、不出界', () => {
  const inputs: [string, DiagramInput][] = [
    ['offset', { unit: 'fractional', kind: 'offset', height: 6, thetaDeg: 30, spacingDisplay: 12, shrinkDisplay: 1.5 }],
    ['offset-marks', { unit: 'fractional', kind: 'offset', height: 6, thetaDeg: 30, spacingDisplay: 12, shrinkDisplay: 1.5, mark1Inches: 25.5, mark2Inches: 37.5 }],
    ['stub', { unit: 'fractional', kind: 'stub', stubHeight: 12, markPoint: 7, takeUp: 5 }],
    ['saddle3', { unit: 'fractional', kind: 'saddle3', height: 4, sideSpacingDisplay: 10, thetaDeg: 30 }],
    ['saddle4', { unit: 'fractional', kind: 'saddle4', height: 6, thetaDeg: 30, legSpacingDisplay: 12, flatWidth: 8 }],
    ['rolling', { unit: 'fractional', kind: 'rolling', rise: 6, roll: 8, trueOffset: 10, rollAngleDeg: 53.13, thetaDeg: 30, spacingDisplay: 20, shrinkDisplay: 2.5 }],
    ['kicked90', { unit: 'fractional', kind: 'kicked90', kickAngleDeg: 15, straightLength: 10, mark2Inches: 16.75, totalGain: 2.5 }],
  ];
  interface Box { id: string; x0: number; y0: number; x1: number; y1: number }
  const box = (id: string, cx: number, baselineY: number, text: string, fs: number): Box => {
    const w = estimateTextWidth(text, fs);
    return { id, x0: cx - w / 2, y0: baselineY - fs * 0.8, x1: cx + w / 2, y1: baselineY + fs * 0.2 };
  };
  for (const [name, input] of inputs) {
    for (const vw of [360, 260]) {
      const d = buildBendDiagram(input, vw, H);
      assert.ok(d, `${name}@${vw} 应有图解`);
      const boxes: Box[] = [];
      d.angles.forEach((a, i) => boxes.push(box(`${name}@${vw} 角${i}[${a.text}]`, a.point.x, a.point.y, a.text, 10.5)));
      d.notes.forEach((n, i) => boxes.push(box(`${name}@${vw} 注${i}[${n.text}]`, n.point.x, n.point.y, n.text, 10)));
      d.dimensions.forEach((dm, i) => boxes.push(box(`${name}@${vw} 尺${i}[${dm.label}]`, dm.labelAt.x, dm.labelAt.y, dm.label, 10.5)));
      for (const b of boxes) {
        assert.ok(b.x0 >= -2 && b.x1 <= vw + 2 && b.y0 >= -2 && b.y1 <= d.splitY + 2, `${b.id} 出界`);
      }
      for (let i = 0; i < boxes.length; i += 1) {
        for (let j = i + 1; j < boxes.length; j += 1) {
          const a = boxes[i];
          const b = boxes[j];
          const overlap = a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1;
          assert.ok(!overlap, `${a.id} 与 ${b.id} 重叠`);
        }
      }
    }
  }
});
