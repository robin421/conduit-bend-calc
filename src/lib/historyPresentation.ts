import { translate, type TranslationKey } from '../i18n/dictionaries.ts';
import type { Lang } from '../i18n/lang.ts';
import type { HistoryEntry, HistoryKind } from './historyStore.ts';
import { parseResultSummary } from './paywallResult.ts';

const TITLE_KEYS: Record<HistoryKind, TranslationKey> = {
  offset: 'home.tool.offset.name',
  stub: 'home.tool.stub.name',
  threePointSaddle: 'home.tool.saddle3.name',
  fourPointSaddle: 'home.tool.saddle4.name',
  rollingOffset: 'home.tool.rollingOffset.name',
  kicked90: 'home.tool.kicked90.name',
};

/** 按当前语言展示历史快照。保留当时的计算结果、单位、弯管器与回填参数。 */
export function localizeHistoryEntry(entry: HistoryEntry, lang: Lang): HistoryEntry {
  if (lang === 'en') return entry;
  let inputSummary = entry.inputSummary;
  if (entry.kind === 'rollingOffset') {
    inputSummary = inputSummary
      .replace(/^rise /i, translate(lang, 'rolling.riseShort') + ' ')
      .replace(/ · roll /i, ' · ' + translate(lang, 'rolling.rollShort') + ' ');
  } else if (entry.kind === 'kicked90') {
    inputSummary = inputSummary
      .replace(/^kick /i, translate(lang, 'history.kick') + ' ')
      .replace(/ · straight /i, ' · ' + translate(lang, 'history.straight') + ' ');
  }
  const parts = parseResultSummary(entry.resultSummary);
  return {
    ...entry,
    title: translate(lang, TITLE_KEYS[entry.kind]),
    inputSummary,
    resultSummary: parts.length
      ? parts.map(({ label, value }) => translate(lang, `paywall.result.${label}`) + ' ' + value).join(' · ')
      : entry.resultSummary,
  };
}

/** 仅在显示时保护单位和英尺英寸组合，复制、分享和搜索仍用普通空格。 */
export function keepMeasurementsTogether(text: string): string {
  return text.replace(/(\d) (?=mm\b)/g, '$1\u00a0').replace(/(\d') (?=\d)/g, '$1\u00a0');
}
