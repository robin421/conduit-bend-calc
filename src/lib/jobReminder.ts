import {
  DeviceEventEmitter,
  Linking,
  NativeModules,
  PermissionsAndroid,
  Platform,
} from 'react-native';

import { parseDeepLinkRoute, type DeepLinkCalcRoute } from './jobReminderCore';

export type { DeepLinkCalcRoute };

export interface JobReminderStatus {
  enabled: boolean;
  triggerAtMs: number | null;
  route: string | null;
  summary: string | null;
}

interface NativeJobReminderModule {
  scheduleNextMorning?(route: string, summary: string): Promise<JobReminderStatus>;
  cancelReminder?(): Promise<JobReminderStatus>;
  getReminderStatus?(): Promise<JobReminderStatus>;
  consumePendingRoute?(): Promise<string | null>;
  isFirebaseTestLab?(): Promise<boolean>;
}

const DEFAULT_STATUS: JobReminderStatus = {
  enabled: false,
  triggerAtMs: null,
  route: null,
  summary: null,
};

let cachedStatus: JobReminderStatus = DEFAULT_STATUS;
const statusListeners = new Set<(status: JobReminderStatus) => void>();

function getNativeModule(): NativeJobReminderModule | null {
  if (Platform.OS !== 'android') return null;
  const mod = (NativeModules as { JobReminderModule?: NativeJobReminderModule }).JobReminderModule;
  return mod ?? null;
}

function notifyStatus(next: JobReminderStatus): void {
  cachedStatus = next;
  for (const listener of statusListeners) {
    listener(next);
  }
}

/** 最近一次读到的状态，供首帧直接显示。 */
export function getCachedJobReminderStatus(): JobReminderStatus {
  return cachedStatus;
}

export function subscribeJobReminderStatus(
  listener: (status: JobReminderStatus) => void,
): () => void {
  statusListeners.add(listener);
  listener(cachedStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

export async function getJobReminderStatus(): Promise<JobReminderStatus> {
  const mod = getNativeModule();
  if (!mod || typeof mod.getReminderStatus !== 'function') {
    return DEFAULT_STATUS;
  }
  try {
    const res = await mod.getReminderStatus();
    const normalized: JobReminderStatus = {
      enabled: Boolean(res?.enabled),
      triggerAtMs: typeof res?.triggerAtMs === 'number' ? res.triggerAtMs : null,
      route: typeof res?.route === 'string' ? res.route : null,
      summary: typeof res?.summary === 'string' ? res.summary : null,
    };
    notifyStatus(normalized);
    return normalized;
  } catch {
    return DEFAULT_STATUS;
  }
}

async function ensurePostNotificationsPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const sdkInt = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version);
  if (!Number.isFinite(sdkInt) || sdkInt < 33) {
    return true;
  }
  try {
    const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (!permission) return true;
    const already = await PermissionsAndroid.check(permission);
    if (already) return true;
    const result = await PermissionsAndroid.request(permission);
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return true;
  }
}

export async function scheduleNextMorningReminder(
  route: string,
  summary = '',
): Promise<{ ok: boolean; status: JobReminderStatus; permissionDenied?: boolean }> {
  const mod = getNativeModule();
  if (!mod || typeof mod.scheduleNextMorning !== 'function') {
    return { ok: false, status: DEFAULT_STATUS };
  }
  const granted = await ensurePostNotificationsPermission();
  if (!granted) {
    return { ok: false, status: cachedStatus, permissionDenied: true };
  }
  try {
    const res = await mod.scheduleNextMorning(route || 'Offset', summary);
    const normalized: JobReminderStatus = {
      enabled: Boolean(res?.enabled),
      triggerAtMs: typeof res?.triggerAtMs === 'number' ? res.triggerAtMs : null,
      route: typeof res?.route === 'string' ? res.route : route,
      summary: typeof res?.summary === 'string' ? res.summary : summary,
    };
    notifyStatus(normalized);
    return { ok: normalized.enabled, status: normalized };
  } catch {
    return { ok: false, status: cachedStatus };
  }
}

export async function cancelJobReminder(): Promise<JobReminderStatus> {
  const mod = getNativeModule();
  if (!mod || typeof mod.cancelReminder !== 'function') {
    notifyStatus(DEFAULT_STATUS);
    return DEFAULT_STATUS;
  }
  try {
    await mod.cancelReminder();
  } catch {
    /* ignore */
  }
  notifyStatus(DEFAULT_STATUS);
  return DEFAULT_STATUS;
}

export async function consumePendingDeepLinkRoute(): Promise<DeepLinkCalcRoute | null> {
  if (Platform.OS === 'web') return null;
  const mod = getNativeModule();
  if (mod && typeof mod.consumePendingRoute === 'function') {
    try {
      const nativeRoute = await mod.consumePendingRoute();
      const parsed = parseDeepLinkRoute(nativeRoute);
      if (parsed) return parsed;
    } catch {
      /* fallback to Linking */
    }
  }
  try {
    const initialUrl = await Linking.getInitialURL();
    return parseDeepLinkRoute(initialUrl);
  } catch {
    return null;
  }
}

export function subscribeDeepLinkRoute(
  listener: (route: DeepLinkCalcRoute) => void,
): () => void {
  if (Platform.OS === 'web') {
    return () => undefined;
  }
  const nativeSub = DeviceEventEmitter.addListener('conduitDeepLink', (raw: unknown) => {
    const parsed = typeof raw === 'string' ? parseDeepLinkRoute(raw) : null;
    if (parsed) listener(parsed);
  });
  const linkingSub = Linking.addEventListener('url', ({ url }) => {
    const parsed = parseDeepLinkRoute(url);
    if (parsed) listener(parsed);
  });
  return () => {
    nativeSub.remove();
    linkingSub.remove();
  };
}
