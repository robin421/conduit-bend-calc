/** 首次付费页顶部展示用户刚算出的结果：把历史摘要拆成「标签 + 数值」，标签按语言翻译。 */

export type ResultLabel = 'm1' | 'm2' | 'spacing' | 'shrink' | 'span' | 'rotation' | 'mark' | 'gain';

export interface ResultPart {
  label: ResultLabel;
  value: string;
}

const PREFIXES: ReadonlyArray<readonly [string, ResultLabel]> = [
  ['m1 ', 'm1'],
  ['m2 ', 'm2'],
  ['spacing ', 'spacing'],
  ['shrink ', 'shrink'],
  ['span ', 'span'],
  ['rotation ', 'rotation'],
  ['mark at ', 'mark'],
  ['total gain ', 'gain'],
];

/** 有任何一段认不出来就返回空数组，由页面显示原文，不丢数字也不猜含义。 */
export function parseResultSummary(summary: string): ResultPart[] {
  const parts: ResultPart[] = [];
  for (const segment of summary.split(' · ')) {
    const text = segment.trim();
    const match = PREFIXES.find(([prefix]) => text.toLowerCase().startsWith(prefix));
    const value = match ? text.slice(match[0].length).trim() : '';
    if (!match || !value) return [];
    parts.push({ label: match[1], value });
  }
  return parts;
}
