import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef } from 'react';

import {
  createHistoryStore,
  HISTORY_LIMIT,
  HISTORY_STORAGE_KEY,
} from './historyStore';
import type { HistoryEntry } from './historyStore';

export {
  createHistoryId,
  HISTORY_LIMIT,
  HISTORY_STORAGE_KEY,
} from './historyStore';
export type {
  HistoryAddResult,
  HistoryEntry,
  HistoryKind,
  HistoryParams,
  HistoryStorage,
} from './historyStore';

const store = createHistoryStore(AsyncStorage);
const listeners = new Set<(entries: HistoryEntry[]) => void>();
/** 最近一次读到或写入后的完整列表；还没读过存储时为 null。 */
let cachedEntries: HistoryEntry[] | null = null;

function publish(entries: HistoryEntry[]): void {
  cachedEntries = entries;
  for (const listener of listeners) listener(entries);
}

/** 同步读取缓存，供历史页首帧直接画列表；null 表示还不知道有没有记录。 */
export function getCachedHistory(): HistoryEntry[] | null {
  return cachedEntries;
}

/** 首页在导航切换完成前也能接收刚落盘的计算结果。 */
export function subscribeHistory(listener: (entries: HistoryEntry[]) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** 读取历史记录（最新在前）。 */
export async function loadHistory(): Promise<HistoryEntry[]> {
  const entries = await store.load();
  cachedEntries = entries;
  return entries;
}

export const HISTORY_AUTO_SAVE_DEBOUNCE_MS = 1500;

/** 写入一条历史记录，返回更新后的列表。区分 auto vs manual 触发，去重未新增时不重复上报 auto 埋点。 */
export async function saveHistory(
  entry: HistoryEntry,
  saveTrigger: 'auto' | 'manual' = 'auto',
): Promise<HistoryEntry[]> {
  const result = await store.addWithMeta(entry);
  const entries = result.entries;
  publish(entries);
  if (saveTrigger === 'manual' || result.added) {
    try {
      (require('./growth') as typeof import('./growth')).trackGrowthEvent('history_saved', {
        bend_type: entry.kind,
        unit_system: entry.params.unit === 'metric' ? 'metric' : 'imperial',
        trigger: saveTrigger,
        save_trigger: saveTrigger,
      });
    } catch { /* best-effort */ }
  }
  return entries;
}

/** 清空全部历史记录。 */
export async function clearHistory(): Promise<void> {
  await store.clear();
  publish([]);
}

/** 将时间戳格式化为 `MM-DD HH:mm`。 */
export function formatHistoryTime(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * 计算结果出现后延迟写入历史，避免实时计算过程中频繁落盘。
 * 默认防抖 1500ms，相同 signature 只写一次。
 */
export function useHistoryAutoSave(
  entry: HistoryEntry | null,
  delayMs = HISTORY_AUTO_SAVE_DEBOUNCE_MS,
  active = true,
): void {
  const lastSaved = useRef<string | null>(null);
  const pending = useRef<HistoryEntry | null>(null);
  const flush = useCallback(() => {
    const next = pending.current;
    if (!next || lastSaved.current === next.signature) return;
    pending.current = null;
    lastSaved.current = next.signature;
    void saveHistory(next, 'auto').catch(() => {
      if (lastSaved.current === next.signature) lastSaved.current = null;
    });
  }, []);

  useEffect(() => {
    if (!active) {
      flush();
      return;
    }
    pending.current = entry;
    if (!entry || lastSaved.current === entry.signature) return;
    const timer = setTimeout(flush, delayMs);
    return () => clearTimeout(timer);
  }, [entry, delayMs, flush, active]);

  // 返回首页时立即落盘，让“继续上次计算”包含刚完成的结果。
  useEffect(() => () => flush(), [flush]);
}
