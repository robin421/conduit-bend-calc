/**
 * 每屏输入记忆：只保存原始文本输入与角度选择，重新进入时恢复。
 * 派生值（*Inches）不持久化，恢复后由各屏现有的文本解析逻辑重算。
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import type { HistoryStorage } from './historyStore.ts';
import { convertLengthInputText, type UnitSystem } from './units.ts';

/** AsyncStorage 存储键前缀。 */
export const SCREEN_MEMORY_KEY_PREFIX = '@cbc:screen:';

export function screenMemoryStorageKey(key: string): string {
  return `${SCREEN_MEMORY_KEY_PREFIX}${key}`;
}

/** 解析存储字符串：损坏数据或非对象回退 initial，合法对象与 initial 合并。 */
export function parseScreenMemory<T extends Record<string, unknown>>(
  raw: string | null,
  initial: T,
): T {
  if (!raw) {
    return initial;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return initial;
    }
    return { ...initial, ...(parsed as Partial<T>) };
  } catch {
    return initial;
  }
}

export function serializeScreenMemory<T extends Record<string, unknown>>(
  value: T,
): string {
  return JSON.stringify(value);
}

/** 预加载用到的批量读取能力（AsyncStorage 自带）。 */
export interface ScreenMemoryBulkStorage {
  getAllKeys(): Promise<readonly string[]>;
  multiGet(keys: string[]): Promise<readonly (readonly [string, string | null])[]>;
}

export interface ScreenMemoryStore {
  load<T extends Record<string, unknown>>(key: string, initial: T): Promise<T>;
  save<T extends Record<string, unknown>>(key: string, value: T): Promise<void>;
  clear(key: string): Promise<void>;
  /**
   * 同步读取进程内缓存；还没读过存储时返回 null。
   * 页面首帧直接用它，避免先画默认值、再跳成上次的输入。
   */
  peek<T extends Record<string, unknown>>(key: string, initial: T): T | null;
  /** 启动时一次读完所有屏幕的记忆，之后 peek 都能同步命中。 */
  preload(bulk: ScreenMemoryBulkStorage): Promise<void>;
}

export function createScreenMemoryStore(
  storage: HistoryStorage,
): ScreenMemoryStore {
  const rawByKey = new Map<string, string | null>();
  let allKeysRead = false;
  return {
    async load<T extends Record<string, unknown>>(
      key: string,
      initial: T,
    ): Promise<T> {
      const storageKey = screenMemoryStorageKey(key);
      const raw = await storage.getItem(storageKey);
      // 读取期间如果已经写入了新值，以新值为准。
      if (!rawByKey.has(storageKey)) rawByKey.set(storageKey, raw);
      return parseScreenMemory(raw, initial);
    },
    async save<T extends Record<string, unknown>>(
      key: string,
      value: T,
    ): Promise<void> {
      const storageKey = screenMemoryStorageKey(key);
      const raw = serializeScreenMemory(value);
      rawByKey.set(storageKey, raw);
      await storage.setItem(storageKey, raw);
    },
    async clear(key: string): Promise<void> {
      rawByKey.set(screenMemoryStorageKey(key), null);
      await storage.removeItem(screenMemoryStorageKey(key));
    },
    peek<T extends Record<string, unknown>>(key: string, initial: T): T | null {
      const raw = rawByKey.get(screenMemoryStorageKey(key));
      if (raw === undefined && !allKeysRead) return null;
      return parseScreenMemory(raw ?? null, initial);
    },
    async preload(bulk: ScreenMemoryBulkStorage): Promise<void> {
      const keys = (await bulk.getAllKeys()).filter((key) =>
        key.startsWith(SCREEN_MEMORY_KEY_PREFIX),
      );
      const pairs = keys.length > 0 ? await bulk.multiGet(keys) : [];
      for (const [storageKey, raw] of pairs) {
        if (!rawByKey.has(storageKey)) rawByKey.set(storageKey, raw);
      }
      allKeysRead = true;
    },
  };
}

const store = createScreenMemoryStore(AsyncStorage);

/** 仅读取刚才在计算页使用的参数，不用示例值填补缺失记录。 */
export function peekOffsetInputs() {
  return store.peek('offset', { heightText: '', inputUnit: '', angle: 0, obstacleDistanceText: '' });
}

/** 启动预加载：读失败时各屏仍按原来的方式自行异步恢复。 */
export function preloadScreenMemory(): Promise<void> {
  return store.preload(AsyncStorage);
}

/**
 * 恢复写入守卫：记录异步恢复完成前用户是否已改动状态。
 * 若 setter 在恢复完成前被调用，迟到的恢复值不得覆盖当前状态
 * （例如从 History 回填输入，或用户在加载完成前手动输入）。
 */
export interface ScreenMemoryRestoreGuard {
  markModified(): void;
  isLoaded(): boolean;
  shouldApplyRestored(): boolean;
  markLoaded(): void;
  reset(): void;
}

export function createScreenMemoryRestoreGuard(): ScreenMemoryRestoreGuard {
  let loaded = false;
  let modified = false;
  return {
    markModified(): void {
      if (!loaded) {
        modified = true;
      }
    },
    isLoaded(): boolean {
      return loaded;
    },
    shouldApplyRestored(): boolean {
      return !modified;
    },
    markLoaded(): void {
      loaded = true;
    },
    reset(): void {
      loaded = false;
      modified = false;
    },
  };
}

/** 恢复完成时：未被本地修改则写入 restored，随后标记已加载。 */
export function settleRestoredMemory<T>(
  guard: ScreenMemoryRestoreGuard,
  restored: T,
  apply: (value: T) => void,
): void {
  if (guard.shouldApplyRestored()) {
    apply(restored);
  }
  guard.markLoaded();
}

/**
 * 屏幕输入记忆 hook：挂载时恢复，之后每次状态变化立即落盘。
 * 缓存里已有记忆时首帧就是恢复后的值；否则先用 initial，异步读完再补上。
 * 返回值与 useState 一致，便于直接替换原有 useState。
 */
export function useScreenMemory<T extends Record<string, unknown>>(
  key: string,
  initial: T,
): [T, Dispatch<SetStateAction<T>>] {
  const [cached] = useState<T | null>(() => store.peek(key, initial));
  const [state, setState] = useState<T>(cached ?? initial);
  const initialRef = useRef(initial);
  const restoredKeyRef = useRef(cached === null ? null : key);
  const guardRef = useRef<ScreenMemoryRestoreGuard | null>(null);
  if (guardRef.current === null) {
    guardRef.current = createScreenMemoryRestoreGuard();
    if (cached !== null) guardRef.current.markLoaded();
  }

  useEffect(() => {
    if (restoredKeyRef.current === key) return;
    restoredKeyRef.current = null;
    const guard = guardRef.current as ScreenMemoryRestoreGuard;
    let cancelled = false;
    guard.reset();
    void store
      .load(key, initialRef.current)
      .then((restored) => {
        if (!cancelled) {
          settleRestoredMemory(guard, restored, setState);
        }
      })
      .catch(() => {
        if (!cancelled) {
          guard.markLoaded();
        }
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  useEffect(() => {
    if (!(guardRef.current as ScreenMemoryRestoreGuard).isLoaded()) {
      return;
    }
    void store.save(key, state).catch(() => undefined);
  }, [key, state]);

  const setMemory = useCallback<Dispatch<SetStateAction<T>>>(
    (action) => {
      (guardRef.current as ScreenMemoryRestoreGuard).markModified();
      setState(action);
    },
    [],
  );

  return [state, setMemory];
}

function inferLegacyUnitFromText(text: string): UnitSystem | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (/(mm|cm|\bm)\s*$/.test(t)) return 'metric';
  if (/["'″′]|\/\d/.test(t)) return 'fractional';
  return null;
}

/**
 * 将记忆中的长度文本从记录时的单位（或旧文本推断的单位）换算为当前单位，
 * 避免切换 Frac ↔ Dec ↔ mm 时把 `6"` 误当 `6 mm`。
 */
export function reconcileScreenMemoryUnit<
  T extends Record<string, unknown> & { inputUnit?: UnitSystem },
>(
  memory: T,
  targetUnit: UnitSystem,
  lengthKeys: readonly (keyof T)[],
): T {
  const fromUnit = memory.inputUnit;
  if (fromUnit === targetUnit) {
    return memory;
  }
  let changed = memory.inputUnit !== targetUnit;
  const next: Record<string, unknown> = { ...memory, inputUnit: targetUnit };
  for (const key of lengthKeys) {
    const raw = memory[key];
    if (typeof raw !== 'string' || raw.trim() === '') continue;
    const sourceUnit = fromUnit ?? inferLegacyUnitFromText(raw);
    if (!sourceUnit || sourceUnit === targetUnit) continue;
    const converted = convertLengthInputText(raw, sourceUnit, targetUnit);
    if (converted !== raw) {
      next[key as string] = converted;
      changed = true;
    }
  }
  return changed ? (next as T) : memory;
}

/**
 * 带单位自动换算的工作台记忆 hook：
 * - 切单位（Frac / Dec / mm）时自动按物理长度换算，不丢精度也不误当毫米/英寸；
 * - 历史回填只需同时传入 `inputUnit: backfill.unit ?? unit`，即可跳过多余换算。
 */
export function useWorkbenchMemory<
  T extends Record<string, unknown> & { inputUnit?: UnitSystem },
>(
  key: string,
  initial: T,
  unit: UnitSystem,
  lengthKeys: readonly (keyof T)[],
): [T, Dispatch<SetStateAction<T>>] {
  const [stored, setMemory] = useScreenMemory<T>(key, { ...initial, inputUnit: unit });
  const lengthKeysRef = useRef(lengthKeys);
  lengthKeysRef.current = lengthKeys;
  // 渲染时就换算好：切单位的那一帧不会把 `6"` 当成 6 mm 画出来。
  const memory = useMemo(
    () => reconcileScreenMemoryUnit(stored, unit, lengthKeysRef.current),
    [stored, unit],
  );

  useEffect(() => {
    setMemory((prev) => reconcileScreenMemoryUnit(prev, unit, lengthKeysRef.current));
  }, [stored.inputUnit, setMemory, unit]);

  return [memory, setMemory];
}

/* ---------- 跨计算器最近障碍高度共享（仅进程内，用于 1-tap 复用） ---------- */

let sharedObstacleHeightInches: number | null = null;
const sharedObstacleListeners = new Set<(inches: number | null) => void>();

export function getSharedObstacleHeight(): number | null {
  return sharedObstacleHeightInches;
}

export function setSharedObstacleHeight(inches: number | null): void {
  const normalized =
    inches !== null && Number.isFinite(inches) && inches > 0
      ? Math.round(inches * 10000) / 10000
      : null;
  if (normalized === null || sharedObstacleHeightInches === normalized) {
    return;
  }
  sharedObstacleHeightInches = normalized;
  for (const listener of sharedObstacleListeners) {
    listener(sharedObstacleHeightInches);
  }
}

/**
 * 「上次高度」按钮要显示的值；不需要显示时返回 null。
 * 用户在本页改过的高度马上就会成为「上次高度」，渲染时直接当作相同处理，
 * 否则每改一次高度、每换一次单位，按钮都会闪现一帧并把下面的内容顶开。
 */
export function reusableObstacleHeight(
  shared: number | null,
  current: number | null,
  editedHere: boolean,
): number | null {
  if (shared === null) return null;
  if (current === null) return shared;
  if (editedHere) return null;
  return Math.abs(shared - current) > 1e-3 ? shared : null;
}

export function useSharedObstacleHeight(): number | null {
  const [height, setHeight] = useState<number | null>(() => sharedObstacleHeightInches);
  useEffect(() => {
    setHeight(sharedObstacleHeightInches);
    sharedObstacleListeners.add(setHeight);
    return () => {
      sharedObstacleListeners.delete(setHeight);
    };
  }, []);
  return height;
}
