import type { HistoryStorage } from './historyStore.ts';
import {
  parseReviewState, REVIEW_STORAGE_KEY, serializeReviewState, shouldRequestInAppReview,
  withReviewRequested, withSuccessfulCalc, type InAppReviewState,
} from './inAppReviewStore.ts';
import type { GrowthEvent, GrowthEventParams } from './growthEvents.ts';

export type ReviewRequestResult = 'ineligible' | 'blocked' | 'unavailable' | 'attempted' | 'failed';
export interface ReviewGateway {
  isAvailable(): Promise<boolean>;
  request(): Promise<void>;
}

/** 展示单位不是新的计算，物理输入和弯管器仍参与去重。 */
export function reviewSignature(signature: string): string {
  return signature.replace(/\|(fractional|decimal|metric)(?=\|cal:|$)/, '');
}

export function createReviewCoordinator(
  storage: HistoryStorage,
  gateway: ReviewGateway,
  options: { now?: () => number; onEvent?: (name: GrowthEvent, params: GrowthEventParams) => void } = {},
) {
  const now = options.now ?? Date.now;
  let state: InAppReviewState | null = null;
  let queue: Promise<void> = Promise.resolve();
  let attemptedThisSession = false;
  let newCalculation = false;
  let quietUntil = 0;
  let session = 0;
  const seen = new Set<string>();

  function serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.then(() => undefined, () => undefined);
    return result;
  }
  function emit(name: GrowthEvent, params: GrowthEventParams): void {
    try { options.onEvent?.(name, params); } catch { /* no effect on the user task */ }
  }
  async function persist(): Promise<void> {
    try { await storage.setItem(REVIEW_STORAGE_KEY, serializeReviewState(state!)); } catch { /* best effort */ }
  }
  async function load(): Promise<InAppReviewState> {
    if (!state) {
      let raw: string | null = null;
      try { raw = await storage.getItem(REVIEW_STORAGE_KEY); } catch { /* use first-open timestamp */ }
      state = parseReviewState(raw, now());
      await persist();
    }
    return state;
  }
  return {
    initialize: () => serialize(load),
    /** 前台会话变化时丢弃尚未执行的旧请求。 */
    beginSession(): void {
      session += 1;
      attemptedThisSession = false;
      newCalculation = false;
      quietUntil = 0;
      seen.clear();
    },
    attemptedThisSession: () => attemptedThisSession,
    /** 中断后：先安静一段时间，还要等用户再算出一个新结果。 */
    holdFor(ms: number): Promise<void> {
      return serialize(async () => {
        quietUntil = now() + ms;
        newCalculation = false;
      });
    },
    noteCalculation(signature: string, status?: string | null): Promise<boolean> {
      const currentSession = session;
      return serialize(async () => {
        if (currentSession !== session || !signature || status === 'impossible') return false;
        const key = reviewSignature(signature);
        if (seen.has(key)) return false;
        await load();
        if (currentSession !== session) return false;
        seen.add(key);
        state = withSuccessfulCalc(state!, true);
        newCalculation = true;
        await persist();
        return true;
      });
    },
    requestWhenIdle(
      isIdle: () => boolean,
      source = 'calculator_home',
    ): Promise<ReviewRequestResult> {
      const currentSession = session;
      return serialize(async () => {
        const current = await load();
        if (currentSession !== session || attemptedThisSession || !newCalculation || now() < quietUntil || !shouldRequestInAppReview(current, now())) return 'ineligible';
        if (!isIdle()) return 'blocked';
        try {
          const available = await gateway.isAvailable();
          if (currentSession !== session || !isIdle()) return 'blocked';
          if (!available) { attemptedThisSession = true; emit('review_request_result', { outcome: 'unavailable' }); return 'unavailable'; }
          const previous = current;
          state = withReviewRequested(current, now());
          await persist();
          if (currentSession !== session || !isIdle()) { state = previous; await persist(); return 'blocked'; }
          attemptedThisSession = true;
          newCalculation = false;
          emit('review_request_attempted', { source });
          await gateway.request();
          emit('review_request_result', { outcome: 'request_returned' });
          return 'attempted'; // The API does not report whether the card was shown.
        } catch {
          if (currentSession !== session) return 'blocked';
          attemptedThisSession = true;
          emit('review_request_result', { outcome: 'failed' });
          return 'failed';
        }
      });
    },
  };
}
