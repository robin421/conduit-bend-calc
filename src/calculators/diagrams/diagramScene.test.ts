import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ThemeColors } from '../../theme.ts';
import { buildBendDiagram, type DiagramInput } from './diagrams.ts';
import { buildDiagramScene } from './diagramScene.ts';

const colors = new Proxy({} as ThemeColors, { get: (_, key) => String(key) });
const inputs: DiagramInput[] = [
  { kind: 'offset', height: 6, thetaDeg: 30, spacingDisplay: 12, shrinkDisplay: 1.5, unit: 'metric' },
  { kind: 'stub', stubHeight: 12, markPoint: 7, unit: 'fractional' },
  { kind: 'saddle3', height: 4, sideSpacingDisplay: 10, thetaDeg: 45, unit: 'fractional' },
  { kind: 'saddle4', height: 4, thetaDeg: 30, legSpacingDisplay: 8, flatWidth: 12, unit: 'metric' },
  { kind: 'rolling', rise: 3, roll: 4, trueOffset: 5, rollAngleDeg: 53.13, thetaDeg: 30,
    spacingDisplay: 10, shrinkDisplay: 1.25, unit: 'fractional' },
  { kind: 'kicked90', kickAngleDeg: 15, straightLength: 10, mark2Inches: 16.75, totalGain: 2.5, unit: 'metric' },
];

for (const input of inputs) {
  test(input.kind + ' 图纸保留弯点、标注和直管下尺方向', () => {
    for (const [w, h] of [[338, 208], [500, 290]]) {
      const diagram = buildBendDiagram(input, w, h);
      assert.ok(diagram);
      const scene = buildDiagramScene(diagram, colors, true, true);
      const labels = scene.filter(item => item.kind === 'text').map(item => item.text);
      const strip = diagram.pipeStrip;
      assert.ok(strip);
      for (const mark of strip.marks) {
        assert.ok(scene.some(item => item.kind === 'text' && item.text === mark.label &&
          item.x === mark.x && item.y < strip.pipeY));
        assert.ok(scene.some(item => item.kind === 'text' && item.text === mark.subLabel &&
          item.x === mark.x && item.y > strip.pipeY));
      }
      for (const dim of diagram.dimensions) assert.ok(labels.includes(dim.label));
      for (const tag of [...diagram.angles, ...diagram.notes]) assert.ok(labels.includes(tag.text));
      assert.ok(scene.some(item => item.kind === 'path' && item.d === diagram.conduitPath));
      for (const arc of diagram.bendArcs) {
        assert.ok(scene.some(item => item.kind === 'circle' && item.cx === arc.point.x && item.cy === arc.point.y));
      }
      assert.doesNotMatch(JSON.stringify(scene), /NaN|Infinity|undefined|null/);
    }
  });
}

test('隐藏网格不影响图纸数据和下尺标注', () => {
  const diagram = buildBendDiagram(inputs[0], 338, 208)!;
  const withGrid = buildDiagramScene(diagram, colors, false, true);
  const withoutGrid = buildDiagramScene(diagram, colors, false, false);
  assert.ok(withGrid.length > withoutGrid.length);
  assert.deepEqual(withGrid.filter(item => item.kind !== 'path' || item.stroke !== colors.diagramGrid), withoutGrid);
});
