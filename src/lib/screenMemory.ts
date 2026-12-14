/**
 * 每屏输入记忆：只保存原始文本输入与角度选择，重新进入时恢复。
 * 派生值（*Inches）不持久化，恢复后由各屏现有的文本解析逻辑重算。
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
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

export interface ScreenMemoryStore {
  load<T extends Record<string, unknown>>(key: string, initial: T): Promise<T>;
  save<T extends Record<string, unknown>>(key: string, value: T): Promise<void>;
  clear(key: string): Promise<void>;
}

export function createScreenMemoryStore(
  storage: HistoryStorage,
): ScreenMemoryStore {
  return {
    async load<T extends Record<string, unknown>>(
      key: string,
      initial: T,
    ): Promise<T> {
      const raw = await storage.getItem(screenMemoryStorageKey(key));
      return parseScreenMemory(raw, initial);
    },
    async save<T extends Record<string, unknown>>(
      key: string,
      value: T,
    ): Promise<void> {
      await storage.setItem(
        screenMemoryStorageKey(key),
        serializeScreenMemory(value),
      );
    },
    async clear(key: string): Promise<void> {
      await storage.removeItem(screenMemoryStorageKey(key));
    },
  };
}

const store = createScreenMemoryStore(AsyncStorage);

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
 * 返回值与 useState 一致，便于直接替换原有 useState。
 */
export function useScreenMemory<T extends Record<string, unknown>>(
  key: string,
  initial: T,
): [T, Dispatch<SetStateAction<T>>] {
  const [state, setState] = useState<T>(initial);
  const initialRef = useRef(initial);
  const guardRef = useRef<ScreenMemoryRestoreGuard | null>(null);
  if (guardRef.current === null) {
    guardRef.current = createScreenMemoryRestoreGuard();
  }

  useEffect(() => {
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
  const [memory, setMemory] = useScreenMemory<T>(key, { ...initial, inputUnit: unit });
  const lengthKeysRef = useRef(lengthKeys);
  lengthKeysRef.current = lengthKeys;

  useEffect(() => {
    setMemory((prev) => reconcileScreenMemoryUnit(prev, unit, lengthKeysRef.current));
  }, [memory.inputUnit, setMemory, unit]);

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
