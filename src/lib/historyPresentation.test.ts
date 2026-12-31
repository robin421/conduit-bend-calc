import assert from 'node:assert/strict';
import { test } from 'node:test';

import { keepMeasurementsTogether, localizeHistoryEntry } from './historyPresentation.ts';
import { filterHistoryEntries, formatHistoryCopyText, formatHistoryExportText, type HistoryEntry } from './historyStore.ts';

const entry: HistoryEntry = {
  kind: 'offset', id: 'o1', title: 'Offset Bend', timestamp: 1, signature: 'original',
  params: { heightText: '150', unit: 'metric', angle: 30, specKey: 'custom|Roll 90' },
  inputSummary: '150 · 30°', resultSummary: 'Spacing 300 mm · shrink 37.5 mm',
};

test('旧记录按当前语言显示、搜索、复制和导出，原值、校准结果及回填数据保持不变', () => {
  const localized = localizeHistoryEntry(entry, 'es');
  assert.equal(localized.title, 'Desplazamiento');
  assert.equal(localized.resultSummary, 'Distancia 300 mm · Contracción 37.5 mm');
  assert.equal(localized.params, entry.params);
  assert.equal(localized.signature, entry.signature);
  assert.equal(filterHistoryEntries([localized], { query: 'desplazamiento 37.5' }).length, 1);
  assert.equal(formatHistoryCopyText(localized),
    'Desplazamiento (150 · 30°) [Roll 90]: Distancia 300 mm · Contracción 37.5 mm');
  const exported = formatHistoryExportText([localized], () => '12:00', 'Historial de trabajo');
  assert.match(exported, /Historial de trabajo \(1\)/);
  assert.ok(exported.includes(localized.resultSummary));
  assert.equal(localizeHistoryEntry(entry, 'en').resultSummary, 'Spacing 300 mm · shrink 37.5 mm');
});

test('六种弯管历史与卷尺标记使用本地化名称，不替换型号中的英文或未知结果', () => {
  const cases = [
    ['offset', '150 · 30°', 'M1 5" · M2 17" · spacing 12"', 'Desplazamiento', '150 · 30°', 'Marca 1 5" · Marca 2 17" · Distancia 12"'],
    ['stub', '12 · Roll 90', 'Mark at 7"', 'Subida de 90°', '12 · Roll 90', 'Marca en 7"'],
    ['threePointSaddle', '3 · 45°', 'Spacing 8" · shrink 1" · span 16"', 'Silla de 3 puntos', '3 · 45°', 'Distancia 8" · Contracción 1" · Largo total 16"'],
    ['fourPointSaddle', '3 · 6 · 30°', 'Spacing 6" · span 18"', 'Silla de 4 puntos', '3 · 6 · 30°', 'Distancia 6" · Largo total 18"'],
    ['rollingOffset', 'rise 3 · roll 4 · 30°', 'Spacing 10" · rotation 53.1°', 'Desplazamiento compuesto', 'Subida 3 · Avance lateral 4 · 30°', 'Distancia 10" · Rotación 53.1°'],
    ['kicked90', 'kick 15° · straight 9', 'Total gain 4-1/4"', '90° con patada', 'Patada 15° · Tramo recto 9', 'Ganancia total 4-1/4"'],
  ] as const;
  for (const [kind, inputSummary, resultSummary, title, input, result] of cases) {
    const value = localizeHistoryEntry({ ...entry, kind, inputSummary, resultSummary }, 'es');
    assert.deepEqual([value.title, value.inputSummary, value.resultSummary], [title, input, result]);
  }
  const unknown = 'Spacing 12" · legacy label 7"';
  assert.equal(localizeHistoryEntry({ ...entry, resultSummary: unknown }, 'es').resultSummary, unknown);
});

test('排版把公制数值和单位、英尺和英寸放在一起，不改写分享内容', () => {
  assert.equal(keepMeasurementsTogether('37.5 mm · 125 mm'), '37.5\u00a0mm · 125\u00a0mm');
  assert.equal(keepMeasurementsTogether("1' 3-3/4\""), "1'\u00a03-3/4\"");
  assert.ok(!formatHistoryCopyText(entry).includes('\u00a0'));
});
