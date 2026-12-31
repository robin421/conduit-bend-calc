import type { EmtTakeUpSize, OffsetAngle } from '../constants.ts';
import type { UnitSystem } from './units.ts';

/** 历史记录最多保留条数（PRD FR7 / 边界情况）。 */
export const HISTORY_LIMIT = 20;

/** AsyncStorage 存储键。 */
export const HISTORY_STORAGE_KEY = 'bendcalc:history:v1';

export type HistoryKind =
  | 'offset'
  | 'stub'
  | 'threePointSaddle'
  | 'fourPointSaddle'
  | 'rollingOffset'
  | 'kicked90';

/** 回填到计算器的原始输入参数。 */
export interface HistoryParams {
  /** 回填原始文本时恢复其单位，避免把公制数字按英寸重算。 */
  unit?: UnitSystem;
  heightText?: string;
  widthText?: string;
  takeUpText?: string;
  selectedSize?: EmtTakeUpSize | null;
  angle?: OffsetAngle;
  /** v1.1：所选弯管机规格键（见 benderSpecs.specKey），回填时解析 */
  specKey?: string;
  /** v1.1 Rolling Offset：上升/侧滚输入 */
  riseText?: string;
  rollText?: string;
  /** v1.1 Kicked 90°：kick 角 / 直段输入 */
  kickText?: string;
  lengthText?: string;
  /** Offset 可选：从管端到障碍物的距离（用于直接给出卷尺 M1/M2 绝对位置） */
  obstacleDistanceText?: string;
}

export interface HistoryEntry {
  /** 唯一 ID（时间戳 + 随机串）。 */
  id: string;
  kind: HistoryKind;
  /** 计算类型显示名，如 "Offset Bend"。 */
  title: string;
  /** 关键输入摘要。 */
  inputSummary: string;
  /** 结果摘要。 */
  resultSummary: string;
  /** 计算时间（毫秒时间戳）。 */
  timestamp: number;
  /** 点击回填所需参数。 */
  params: HistoryParams;
  /** 去重标识：相同计算参数视为同一条。 */
  signature: string;
}

/** 最小存储接口，便于在测试中注入内存实现。 */
export interface HistoryStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export function createHistoryId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 只保留最新的前 limit 条。 */
export function capHistory(
  entries: readonly HistoryEntry[],
  limit: number = HISTORY_LIMIT,
): HistoryEntry[] {
  if (limit <= 0) {
    return [];
  }
  return entries.slice(0, limit);
}

function isHistoryEntry(value: unknown): value is HistoryEntry {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === 'string' &&
    typeof entry.kind === 'string' &&
    ['offset', 'stub', 'threePointSaddle', 'fourPointSaddle', 'rollingOffset', 'kicked90'].includes(entry.kind) &&
    typeof entry.title === 'string' &&
    typeof entry.inputSummary === 'string' &&
    typeof entry.resultSummary === 'string' &&
    typeof entry.timestamp === 'number' &&
    typeof entry.signature === 'string' &&
    typeof entry.params === 'object' &&
    entry.params !== null &&
    !Array.isArray(entry.params) &&
    ((entry.params as HistoryParams).unit === undefined ||
      ['fractional', 'decimal', 'metric'].includes((entry.params as HistoryParams).unit as string))
  );
}

/** 解析存储字符串，非法/损坏数据返回空数组，不抛异常。 */
export function parseHistory(raw: string | null): HistoryEntry[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return capHistory(parsed.filter(isHistoryEntry));
  } catch {
    return [];
  }
}

export function serializeHistory(entries: readonly HistoryEntry[]): string {
  return JSON.stringify(entries);
}

/** 按弯形与关键字过滤历史记录（大小写不敏感，多词 AND 匹配）。 */
export function filterHistoryEntries(
  entries: readonly HistoryEntry[],
  options?: { kind?: HistoryKind | 'all'; query?: string },
): HistoryEntry[] {
  const kind = options?.kind ?? 'all';
  const tokens = (options?.query ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);
  return entries.filter((entry) => {
    if (kind !== 'all' && entry.kind !== kind) {
      return false;
    }
    if (tokens.length === 0) {
      return true;
    }
    const haystack =
      `${entry.title} ${entry.inputSummary} ${entry.resultSummary} ${entry.params.specKey ?? ''}`.toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

function formatSpecForExport(specKeyValue: string | undefined): string {
  if (!specKeyValue) return '';
  if (specKeyValue.startsWith('custom|')) {
    return specKeyValue.slice('custom|'.length);
  }
  return specKeyValue.split('|').join(' ');
}

/** 格式化单条历史记录用于一键复制。 */
export function formatHistoryCopyText(entry: HistoryEntry): string {
  const bender = formatSpecForExport(entry.params.specKey);
  const benderSuffix = bender ? ` [${bender}]` : '';
  return `${entry.title} (${entry.inputSummary})${benderSuffix}: ${entry.resultSummary}`;
}

/** 格式化多条历史记录用于工地导出分享。 */
export function formatHistoryExportText(
  entries: readonly HistoryEntry[],
  formatTime: (timestamp: number) => string,
  heading = 'Job History',
): string {
  if (entries.length === 0) {
    return '';
  }
  const header = `Conduit Bend Calc — ${heading} (${entries.length})`;
  const rows = entries.map((entry) => {
    const timeStr = formatTime(entry.timestamp);
    const bender = formatSpecForExport(entry.params.specKey);
    const benderPart = bender ? ` [${bender}]` : '';
    return `[${timeStr}] ${entry.title}${benderPart} · ${entry.inputSummary} => ${entry.resultSummary}`;
  });
  return `${header}\n${rows.join('\n')}`;
}

export interface HistoryAddResult {
  entries: HistoryEntry[];
  /** true = 新签名首次写入；false = 去重跳过或仅刷新已有条目顺序。 */
  added: boolean;
  deduplicated: boolean;
}

export interface HistoryStore {
  load(): Promise<HistoryEntry[]>;
  add(entry: HistoryEntry): Promise<HistoryEntry[]>;
  addWithMeta?(entry: HistoryEntry): Promise<HistoryAddResult>;
  clear(): Promise<void>;
}

/**
 * 基于注入存储的历史记录仓库。
 * add 会把新记录放到最前，超过 HISTORY_LIMIT 自动挤掉最旧一条；
 * - 若最新一条 signature 相同，直接跳过不写入；
 * - 若历史中已存在相同 signature（非连续重复），移至最前并更新时间戳，不产生重复条目。
 */
export function createHistoryStore(storage: HistoryStorage): HistoryStore & {
  addWithMeta(entry: HistoryEntry): Promise<HistoryAddResult>;
} {
  let writes: Promise<void> = Promise.resolve();
  function mutate<T>(operation: () => Promise<T>): Promise<T> {
    const result = writes.then(operation);
    writes = result.then(() => undefined, () => undefined);
    return result;
  }

  async function read(): Promise<HistoryEntry[]> {
    const raw = await storage.getItem(HISTORY_STORAGE_KEY);
    return parseHistory(raw);
  }

  function addWithMeta(entry: HistoryEntry): Promise<HistoryAddResult> {
    return mutate(async () => {
      const current = await read();
      if (current[0]?.signature === entry.signature) {
        return { entries: current, added: false, deduplicated: true };
      }
      const existingIndex = current.findIndex((item) => item.signature === entry.signature);
      if (existingIndex > 0) {
        const withoutDup = current.filter((_, idx) => idx !== existingIndex);
        const next = capHistory([entry, ...withoutDup]);
        await storage.setItem(HISTORY_STORAGE_KEY, serializeHistory(next));
        return { entries: next, added: false, deduplicated: true };
      }
      const next = capHistory([entry, ...current]);
      await storage.setItem(HISTORY_STORAGE_KEY, serializeHistory(next));
      return { entries: next, added: true, deduplicated: false };
    });
  }

  return {
    async load(): Promise<HistoryEntry[]> {
      await writes;
      return read();
    },
    addWithMeta,
    async add(entry: HistoryEntry): Promise<HistoryEntry[]> {
      const res = await addWithMeta(entry);
      return res.entries;
    },
    clear(): Promise<void> {
      return mutate(() => storage.removeItem(HISTORY_STORAGE_KEY));
    },
  };
}
