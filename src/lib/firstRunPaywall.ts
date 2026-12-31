import type { HistoryStorage } from './historyStore.ts';
import { parseReviewState, REVIEW_STORAGE_KEY } from './inAppReviewStore.ts';

export const PRO_HINT_STORAGE_KEY = 'bendcalc:proHint:v1';
export const LEGACY_FIRST_RUN_KEY = 'bendcalc:firstRunPaywall:v1';
export const PRO_HINT_SESSION_MS = 30 * 60 * 1000;

export function isNewProSession(elapsedMs: number): boolean {
  return elapsedMs > PRO_HINT_SESSION_MS;
}

type Storage = Pick<HistoryStorage, 'getItem' | 'setItem'>;
type HintState = 'waiting' | 'eligible' | 'seen';

/** 评分尝试和回访提示分别持久化。当前会话不展示刚获资格的提示。 */
export function createProHintGate(storage: Storage) {
  let state: HintState = 'waiting';
  let ready = false;
  let session = 0;
  let eligibleFrom = Infinity;
  let suspended = false;
  let blocked = false;
  let introducedThisSession = false;
  let candidate: string | null = null;
  let shown: string | null = null;
  let writes: Promise<void> = Promise.resolve();
  let version = 0;
  const listeners = new Set<() => void>();
  const notify = () => { version++; for (const listener of listeners) listener(); };
  function save(next: HintState) {
    state = next;
    writes = writes.then(() => storage.setItem(PRO_HINT_STORAGE_KEY, next)).catch(() => undefined);
  }
  function clear() { candidate = null; shown = null; }
  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot() { return version; },
    async initialize() {
      try {
        const [raw, review] = await Promise.all([storage.getItem(PRO_HINT_STORAGE_KEY), storage.getItem(REVIEW_STORAGE_KEY)]);
        // 旧版首次付费页标记无法证明评分请求或本次介绍已经发生。
        if (raw === 'seen') state = 'seen';
        else if (raw === 'eligible' || parseReviewState(review).lastRequestedAt !== null) {
          state = 'eligible';
          eligibleFrom = -1;
          if (raw !== 'eligible') save('eligible');
        }
        ready = true;
        notify();
      } catch { /* 存储不可用时不主动展示 */ }
    },
    beginSession() {
      session += 1;
      suspended = false;
      introducedThisSession = false;
      clear();
      notify();
    },
    setBlocked(value: boolean) {
      if (blocked !== value) { blocked = value; notify(); }
    },
    canReview() { return !introducedThisSession && !suspended; },
    noteReviewAttempt() {
      if (!ready || state === 'seen') return;
      clear();
      eligibleFrom = session;
      save('eligible');
      notify();
    },
    notePaywallOpened() {
      suspended = true;
      clear();
      notify();
    },
    noteCalculation(signature: string) {
      if (!signature || !ready || suspended) return;
      if (candidate !== signature && shown !== signature) {
        clear();
        if (state === 'eligible' && session > eligibleFrom) candidate = signature;
        notify();
      }
    },
    isVisible(signature: string | null, enabled: boolean) {
      return Boolean(ready && !blocked && enabled && !suspended && signature &&
        ((state === 'eligible' && session > eligibleFrom && candidate === signature) ||
         (state === 'seen' && shown === signature)));
    },
    markVisible(signature: string) {
      if (state !== 'eligible' || blocked || suspended || candidate !== signature || session <= eligibleFrom) return;
      introducedThisSession = true;
      shown = signature;
      candidate = null;
      save('seen');
      notify();
    },
    leaveResult(signature: string) {
      if (shown === signature || candidate === signature) { clear(); notify(); }
    },
    dismiss() {
      if (shown || candidate) { clear(); notify(); }
    },
    flush: () => writes,
  };

}
