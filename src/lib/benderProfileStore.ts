/**
 * BenderProfile 仓库（P0-2）：userProfiles + activeId 全局单例，
 * AsyncStorage + 进程内缓存 + listeners（仿 benderSpecStore.ts）。
 *
 * 只持久化用户档案（custom / calibrated）；内置 Standard 预设每次实时生成。
 * 首次加载若无档案存储但有旧数据，自动迁移（见 profile.migrateLegacyProfiles）。
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { defaultBenderSpec, specKey } from '../calculators/geometry/benderSpecs.ts';
import type { BenderSpec } from '../constants.ts';
import { parseCustomSpecs } from './customSpecsStore.ts';
import type { HistoryStorage } from './historyStore.ts';
import {
  isCalibratedProfile,
  migrateLegacyProfiles,
  profileSpecKey,
  profileToSpec,
  specToProfile,
  standardCounterpart,
  standardProfileId,
  standardProfiles,
  type BenderProfile,
} from './profile.ts';

/** 新档案存储键。 */
export const PROFILE_STORAGE_KEY = 'bendcalc:bender-profiles:v1';
/** 旧单规格键（保留不删，可回滚）。 */
export const LEGACY_SPEC_STORAGE_KEY = '@cbc:bender-spec-v1';
/** 旧 Custom 列表键（保留不删，可回滚）。 */
export const LEGACY_CUSTOM_SPECS_KEY = 'bendcalc:customSpecs:v1';
/** 最近使用弯管器保留上限。 */
export const RECENT_BENDER_LIMIT = 4;

/** off = 没有通行证或已买断；active = 新存的档案打上标记；expired = 带标记的档案锁住。 */
export type PassMode = 'off' | 'active' | 'expired';

export interface ProfileState {
  version: 1;
  userProfiles: BenderProfile[];
  activeId: string;
  recentIds?: string[];
  passMode?: Exclude<PassMode, 'off'>;
  /** 到期时正在用的档案和替换它的标准档案；再次解锁后据此换回来。 */
  passReturn?: { lockedId: string; standardId: string };
  /** 到期提示还没被用户点掉；应用中途被关，下次打开要再提示。 */
  passNoticePending?: true;
}

/** 通行证状态变化对当前弯管器的影响，供界面明确告诉用户。 */
export interface PassModeChange {
  from: PassMode;
  to: PassMode;
  /** 被换下的档案和换上的标准档案。 */
  switchedOff: { profile: BenderProfile; standard: BenderProfile } | null;
  /** 重新解锁后换回来的档案。 */
  switchedBack: BenderProfile | null;
}

export function isPassLocked(state: Pick<ProfileState, 'passMode'>, profile: BenderProfile): boolean {
  return state.passMode === 'expired' && profile.proPass === true;
}

function usableProfiles(state: ProfileState): BenderProfile[] {
  return state.userProfiles.filter((profile) => !isPassLocked(state, profile));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isValidProfile(value: unknown): value is BenderProfile {
  if (!isRecord(value)) {
    return false;
  }
  const source = value.source;
  return (
    typeof value.id === 'string' &&
    value.id !== '' &&
    typeof value.name === 'string' &&
    value.name !== '' &&
    (source === 'custom' || source === 'calibrated') &&
    typeof value.bendRadius === 'number' &&
    Number.isFinite(value.bendRadius) &&
    value.bendRadius > 0 &&
    typeof value.takeUp === 'number' &&
    Number.isFinite(value.takeUp) &&
    value.takeUp > 0 &&
    (value.nominalDeduct === null || typeof value.nominalDeduct === 'number') &&
    (value.actualDeduct === null || typeof value.actualDeduct === 'number') &&
    (value.calibrationOffset === undefined ||
      (typeof value.calibrationOffset === 'number' &&
        Number.isFinite(value.calibrationOffset)))
  );
}

/** 解析档案存储，非法/损坏返回 null（由调用方决定迁移或默认）。 */
export function parseProfileState(raw: string | null): ProfileState | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 1) {
      return null;
    }
    const userProfiles = Array.isArray(parsed.userProfiles)
      ? parsed.userProfiles.filter(isValidProfile).map((profile) => ({
          ...profile,
          calibrationOffset:
            typeof profile.calibrationOffset === 'number' ? profile.calibrationOffset : 0,
          calibrationDate: profile.calibrationDate ?? null,
          gain: profile.gain ?? null,
        }))
      : [];
    if (typeof parsed.activeId !== 'string' || parsed.activeId === '') {
      return null;
    }
    const recentIds = Array.isArray(parsed.recentIds)
      ? parsed.recentIds
          .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
          .slice(0, RECENT_BENDER_LIMIT)
      : undefined;
    const passReturn = isRecord(parsed.passReturn)
      && typeof parsed.passReturn.lockedId === 'string'
      && typeof parsed.passReturn.standardId === 'string'
      ? { lockedId: parsed.passReturn.lockedId, standardId: parsed.passReturn.standardId }
      : null;
    return {
      version: 1,
      userProfiles,
      activeId: parsed.activeId,
      ...(recentIds && recentIds.length > 0 ? { recentIds } : {}),
      ...(parsed.passMode === 'active' || parsed.passMode === 'expired' ? { passMode: parsed.passMode } : {}),
      ...(passReturn ? { passReturn } : {}),
      ...(parsed.passNoticePending === true ? { passNoticePending: true } : {}),
    };
  } catch {
    return null;
  }
}

export function withRecentProfileId(
  recentIds: readonly string[] | undefined,
  id: string,
): string[] {
  const next = [id, ...(recentIds ?? []).filter((item) => item !== id)];
  return next.slice(0, RECENT_BENDER_LIMIT);
}

export function resolveRecentProfiles(
  profiles: readonly BenderProfile[],
  recentIds: readonly string[] | undefined,
  excludeId?: string,
): BenderProfile[] {
  if (!recentIds || recentIds.length === 0) return [];
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const out: BenderProfile[] = [];
  for (const id of recentIds) {
    if (excludeId && id === excludeId) continue;
    const found = byId.get(id);
    if (found) out.push(found);
  }
  return out;
}

export function serializeProfileState(state: ProfileState): string {
  return JSON.stringify(state);
}

/** 全部档案 = 内置 Standard 预设 + 用户档案。 */
export function allProfiles(userProfiles: readonly BenderProfile[]): BenderProfile[] {
  return [...standardProfiles(), ...userProfiles];
}

function defaultActiveId(): string {
  return standardProfileId(defaultBenderSpec());
}

function parseLegacySpec(raw: string | null): BenderSpec | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return null;
    }
    if (
      typeof parsed.brand === 'string' &&
      typeof parsed.conduit === 'string' &&
      typeof parsed.centerlineRadius === 'number' &&
      Number.isFinite(parsed.centerlineRadius) &&
      parsed.centerlineRadius > 0 &&
      typeof parsed.takeUp === 'number' &&
      Number.isFinite(parsed.takeUp) &&
      parsed.takeUp > 0
    ) {
      return parsed as unknown as BenderSpec;
    }
    return null;
  } catch {
    return null;
  }
}

/** 从旧键读取并迁移；无旧数据返回 null。 */
export async function loadMigratedState(
  storage: HistoryStorage,
): Promise<ProfileState | null> {
  const legacySpec = parseLegacySpec(await storage.getItem(LEGACY_SPEC_STORAGE_KEY));
  const customRaw = await storage.getItem(LEGACY_CUSTOM_SPECS_KEY);
  const customSpecs = parseCustomSpecs(customRaw);
  if (!legacySpec && customSpecs.length === 0) {
    return null;
  }
  const userProfiles = migrateLegacyProfiles(legacySpec, customSpecs);
  return {
    version: 1,
    userProfiles,
    activeId: userProfiles[0]?.id ?? defaultActiveId(),
  };
}

async function loadInitialState(storage: HistoryStorage): Promise<ProfileState> {
  const raw = await storage.getItem(PROFILE_STORAGE_KEY);
  const parsed = parseProfileState(raw);
  if (parsed) {
    return parsed;
  }
  const migrated = await loadMigratedState(storage);
  if (migrated) {
    try {
      await storage.setItem(PROFILE_STORAGE_KEY, serializeProfileState(migrated));
    } catch {
      // 迁移落盘失败不影响本次使用。
    }
    return migrated;
  }
  return { version: 1, userProfiles: [], activeId: defaultActiveId() };
}

/* ---------- 可测试仓库工厂 + 全局单例 ---------- */

export interface BenderProfileStore {
  load(): Promise<ProfileState>;
  getState(): ProfileState | null;
  setActive(id: string): void;
  upsert(profile: BenderProfile): void;
  remove(id: string): void;
  setCalibrationOffset(id: string, offset: number, now: number): void;
  selectSpecByValue(spec: BenderSpec): void;
  setPassMode(mode: PassMode): Promise<PassModeChange | null>;
  acknowledgePassNotice(): void;
  subscribe(listener: (state: ProfileState) => void): () => void;
}

export function createBenderProfileStore(storage: HistoryStorage): BenderProfileStore {
  let cachedState: ProfileState | null = null;
  let loadPromise: Promise<ProfileState> | null = null;
  let pendingActiveId: string | null = null;
  const pendingUpserts: BenderProfile[] = [];
  const listeners = new Set<(state: ProfileState) => void>();

  function notify(state: ProfileState): void {
    for (const listener of listeners) {
      listener(state);
    }
  }

  function persist(state: ProfileState): void {
    cachedState = state;
    notify(state);
    void storage.setItem(PROFILE_STORAGE_KEY, serializeProfileState(state)).catch(() => undefined);
  }

  function mergeUpsert(base: ProfileState, profile: BenderProfile): ProfileState {
    const same = (item: BenderProfile) => item.id === profile.id || item.name === profile.name;
    const { proPass: _previousMark, ...clean } = profile;
    // 覆盖的是本来就免费可用的档案时不打标记，到期后不能把它收走。
    const viaPass = base.passMode === 'active'
      && !base.userProfiles.some((item) => same(item) && !item.proPass);
    const saved: BenderProfile = viaPass ? { ...clean, proPass: true } : clean;
    return { ...base, userProfiles: [saved, ...base.userProfiles.filter((item) => !same(item))] };
  }

  async function ensureLoaded(): Promise<ProfileState> {
    if (cachedState) {
      return cachedState;
    }
    if (!loadPromise) {
      loadPromise = loadInitialState(storage).then((loaded) => {
        let next = loaded;
        let dirty = false;
        if (pendingUpserts.length > 0) {
          for (const item of pendingUpserts) {
            next = mergeUpsert(next, item);
          }
          pendingUpserts.length = 0;
          dirty = true;
        }
        if (pendingActiveId) {
          const all = allProfiles(usableProfiles(next));
          if (all.some((p) => p.id === pendingActiveId)) {
            next = {
              ...next,
              activeId: pendingActiveId,
              recentIds: withRecentProfileId(next.recentIds, pendingActiveId),
            };
            dirty = true;
          }
          pendingActiveId = null;
        }
        cachedState = next;
        notify(next);
        if (dirty) {
          void storage.setItem(PROFILE_STORAGE_KEY, serializeProfileState(next)).catch(() => undefined);
        }
        return next;
      });
    }
    return loadPromise;
  }

  function setActive(id: string): void {
    if (!cachedState) {
      pendingActiveId = id;
      void ensureLoaded();
      return;
    }
    const target = cachedState.userProfiles.find((item) => item.id === id);
    if (target && isPassLocked(cachedState, target)) return;
    const recentIds = withRecentProfileId(cachedState.recentIds, id);
    if (
      cachedState.activeId === id &&
      cachedState.recentIds?.[0] === id
    ) {
      return;
    }
    persist({ ...cachedState, activeId: id, recentIds });
  }

  function upsert(profile: BenderProfile): void {
    if (!cachedState) {
      const idx = pendingUpserts.findIndex(
        (item) => item.id === profile.id || item.name === profile.name,
      );
      if (idx >= 0) pendingUpserts.splice(idx, 1);
      pendingUpserts.push(profile);
      void ensureLoaded();
      return;
    }
    persist(mergeUpsert(cachedState, profile));
  }

  function remove(id: string): void {
    if (!cachedState) return;
    const userProfiles = cachedState.userProfiles.filter((item) => item.id !== id);
    const activeId = cachedState.activeId === id ? defaultActiveId() : cachedState.activeId;
    const recentIds = (cachedState.recentIds ?? []).filter((item) => item !== id);
    persist({ ...cachedState, userProfiles, activeId, recentIds });
  }

  function setCalibrationOffset(id: string, offset: number, now: number): void {
    if (!cachedState) return;
    const userProfiles = cachedState.userProfiles.map((item) =>
      item.id === id ? { ...item, calibrationOffset: offset, calibrationDate: now } : item,
    );
    persist({ ...cachedState, userProfiles });
  }

  function selectSpecByValue(spec: BenderSpec): void {
    const key = specKey(spec);
    const candidates = allProfiles(cachedState ? usableProfiles(cachedState) : pendingUpserts);
    const match = candidates.find((profile) => profileSpecKey(profile) === key);
    if (match) {
      setActive(match.id);
      return;
    }
    const profile = specToProfile(spec, { source: 'custom' });
    upsert(profile);
    setActive(profile.id);
  }

  async function setPassMode(mode: PassMode): Promise<PassModeChange | null> {
    await ensureLoaded();
    const current = cachedState!;
    const from = current.passMode ?? 'off';
    const { passMode: _mode, passReturn, passNoticePending, ...base } = current;
    if (from === mode) {
      if (mode !== 'expired' || !passNoticePending) return null;
      const locked = passReturn && base.activeId === passReturn.standardId
        ? base.userProfiles.find((item) => item.id === passReturn.lockedId)
        : undefined;
      return {
        from: 'active',
        to: 'expired',
        switchedOff: locked ? { profile: locked, standard: standardCounterpart(locked) } : null,
        switchedBack: null,
      };
    }
    const change: PassModeChange = { from, to: mode, switchedOff: null, switchedBack: null };
    if (mode === 'expired') {
      const next: ProfileState = {
        ...base,
        passMode: 'expired',
        ...(from === 'active' ? { passNoticePending: true as const } : {}),
      };
      const active = base.userProfiles.find((item) => item.id === base.activeId);
      if (!active?.proPass) {
        persist(next);
        return change;
      }
      const standard = standardCounterpart(active);
      persist({
        ...next,
        activeId: standard.id,
        recentIds: withRecentProfileId(base.recentIds, standard.id),
        passReturn: { lockedId: active.id, standardId: standard.id },
        passNoticePending: true,
      });
      return { ...change, switchedOff: { profile: active, standard } };
    }
    const next: ProfileState = mode === 'active' ? { ...base, passMode: 'active' } : base;
    // 到期后用户自己换过弯管器，就尊重他现在的选择。
    const back = passReturn && base.activeId === passReturn.standardId
      ? base.userProfiles.find((item) => item.id === passReturn.lockedId) ?? null
      : null;
    persist(back
      ? { ...next, activeId: back.id, recentIds: withRecentProfileId(base.recentIds, back.id) }
      : next);
    return { ...change, switchedBack: back };
  }

  function acknowledgePassNotice(): void {
    if (!cachedState?.passNoticePending) return;
    const { passNoticePending: _seen, ...rest } = cachedState;
    persist(rest);
  }

  return {
    load: ensureLoaded,
    getState: () => cachedState,
    setActive,
    upsert,
    remove,
    setCalibrationOffset,
    selectSpecByValue,
    setPassMode,
    acknowledgePassNotice,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const defaultStore = createBenderProfileStore(AsyncStorage);

/** 确保本地档案已从 AsyncStorage 加载到内存（冷启动续接前调用）。 */
export function loadBenderProfiles(): Promise<ProfileState> {
  return defaultStore.load();
}

/** 当前内存快照（可能尚未加载完成，返回 null）。 */
export function getProfileState(): ProfileState | null {
  return defaultStore.getState();
}

export function setActiveProfile(id: string): void {
  defaultStore.setActive(id);
}

/** 新增或按 id / 名称覆盖一条用户档案。 */
export function upsertProfile(profile: BenderProfile): void {
  defaultStore.upsert(profile);
}

export function setProfilePassMode(mode: PassMode): Promise<PassModeChange | null> {
  return defaultStore.setPassMode(mode);
}

/** 用户点掉到期提示后调用。 */
export function acknowledgePassNotice(): void {
  defaultStore.acknowledgePassNotice();
}

/** 历史记录用的是一个已锁住的档案时返回它，好提示用户这次会改用别的弯管器。 */
export function lockedProfileForSpecKey(key: string | undefined): BenderProfile | null {
  const state = defaultStore.getState();
  if (!state || !key) return null;
  return state.userProfiles.find((item) => isPassLocked(state, item) && profileSpecKey(item) === key) ?? null;
}

export function removeProfile(id: string): void {
  defaultStore.remove(id);
}

/** Expected→Actual / Guided Calibration 落点：更新累积校正量。 */
export function setProfileCalibrationOffset(id: string, offset: number, now: number): void {
  defaultStore.setCalibrationOffset(id, offset, now);
}

export interface UseBenderProfilesResult {
  profiles: BenderProfile[];
  /** 此刻能用的用户档案；通行证到期后锁住的不在里面。 */
  userProfiles: BenderProfile[];
  lockedProfiles: BenderProfile[];
  recentProfiles: BenderProfile[];
  activeProfile: BenderProfile;
  ready: boolean;
  setActive: (id: string) => void;
  upsert: (profile: BenderProfile) => void;
  remove: (id: string) => void;
}

export function useBenderProfiles(): UseBenderProfilesResult {
  const [state, setState] = useState<ProfileState | null>(() => defaultStore.getState());
  const [ready, setReady] = useState(defaultStore.getState() !== null);

  useEffect(() => {
    let cancelled = false;
    const listener = (next: ProfileState) => {
      if (!cancelled) {
        setState(next);
      }
    };
    const unsubscribe = defaultStore.subscribe(listener);
    void defaultStore
      .load()
      .then((value) => {
        if (!cancelled) {
          setState(value);
          setReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setReady(true);
        }
      });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const current: ProfileState =
    state ?? { version: 1, userProfiles: [], activeId: defaultActiveId() };
  const userProfiles = usableProfiles(current);
  const profiles = allProfiles(userProfiles);
  const activeProfile =
    profiles.find((profile) => profile.id === current.activeId) ??
    profiles.find((profile) => profile.id === defaultActiveId()) ??
    profiles[0];
  const recentProfiles = resolveRecentProfiles(profiles, current.recentIds, activeProfile.id);

  const setActive = useCallback((id: string) => defaultStore.setActive(id), []);
  const upsert = useCallback((profile: BenderProfile) => defaultStore.upsert(profile), []);
  const remove = useCallback((id: string) => defaultStore.remove(id), []);

  return {
    profiles,
    userProfiles,
    lockedProfiles: current.userProfiles.filter((profile) => isPassLocked(current, profile)),
    recentProfiles,
    activeProfile,
    ready,
    setActive,
    upsert,
    remove,
  };
}

/** 选中档案对应的计算引擎规格。 */
export function activeSpec(activeProfile: BenderProfile): BenderSpec {
  return profileToSpec(activeProfile);
}

/** 按 specKey 选中已有档案；找不到则 upsert 为 custom 并选中。 */
export function selectSpecByValue(spec: BenderSpec): void {
  defaultStore.selectSpecByValue(spec);
}

export { isCalibratedProfile };
export { profileToSpec, specToProfile, standardProfiles } from './profile.ts';
