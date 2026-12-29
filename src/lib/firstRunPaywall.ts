/**
 * 新用户首次付费页的判定（纯逻辑，可 node 单测）。
 *
 * 顺序：算出第一个有效结果 → 下一次切换标签时弹一次付费页 → 没买的再请评分。
 * 每次安装只自动弹一次；老用户升级上来不弹；用户自己打开过付费页也算看过。
 */
import type { HistoryStorage } from './historyStore.ts';
import { HISTORY_STORAGE_KEY } from './historyStore.ts';
import type { ProAccess } from './iap.ts';
import { REVIEW_STORAGE_KEY } from './inAppReviewStore.ts';
import { reviewSignature } from './reviewCoordinator.ts';

export const FIRST_RUN_PAYWALL_STORAGE_KEY = 'bendcalc:firstRunPaywall:v1';

/** 自动付费页关闭后，至少安静这么久才可以请求评分。 */
export const REVIEW_QUIET_AFTER_PAYWALL_MS = 60_000;

/**
 * - 'paywall'：现在弹付费页；
 * - 'wait'：该轮到付费页，但此刻不合适，评分也先让位；
 * - 'review'：不归付费页管，走原来的评分流程。
 */
export type FirstRunDecision = 'paywall' | 'wait' | 'review';

export interface FirstRunPaywallInput {
  access: ProAccess;
  pendingPurchase: boolean;
  /** 这次启动已经从商店拿到价格；缓存的旧价格不算。 */
  hasStorePrice: boolean;
  reviewAttempted: boolean;
  /** 历史记录的计算标识，最新在前。 */
  historySignatures: readonly string[];
  /** 刚切换过标签，并且页面空闲、没有别的提示。 */
  canOpen: boolean;
}

type GateStorage = Pick<HistoryStorage, 'getItem' | 'setItem'>;

export interface FirstRunPaywallGate {
  /** 必须先于评分模块初始化：它会写入首次打开时间，之后就分不出新老用户了。 */
  initialize(): Promise<void>;
  noteValidResult(signature: string): void;
  /** 本次启动里最新的有效弯管结果在历史中的位置；没有时为 -1。 */
  latestResultIndex(historySignatures: readonly string[]): number;
  decide(input: FirstRunPaywallInput): FirstRunDecision;
  markSeen(): void;
}

export function createFirstRunPaywallGate(storage: GateStorage): FirstRunPaywallGate {
  // 没读完存储前一律当作不能弹。
  let eligible = false;
  let seen = false;
  const validResults = new Set<string>();

  function save(value: 'eligible' | 'seen'): void {
    void storage.setItem(FIRST_RUN_PAYWALL_STORAGE_KEY, value).catch(() => undefined);
  }
  function latestResultIndex(historySignatures: readonly string[]): number {
    return historySignatures.findIndex((signature) => validResults.has(reviewSignature(signature)));
  }

  return {
    async initialize() {
      try {
        const [saved, review, history] = await Promise.all([
          storage.getItem(FIRST_RUN_PAYWALL_STORAGE_KEY),
          storage.getItem(REVIEW_STORAGE_KEY),
          storage.getItem(HISTORY_STORAGE_KEY),
        ]);
        if (seen) return;
        if (saved !== null) {
          eligible = saved === 'eligible';
          return;
        }
        eligible = review === null && history === null;
        save(eligible ? 'eligible' : 'seen');
      } catch {
        // 读不到就不打扰用户，下次启动再判断。
      }
    },
    noteValidResult(signature) {
      validResults.add(reviewSignature(signature));
    },
    latestResultIndex,
    decide(input) {
      if (!eligible || input.access === 'unlocked' || input.pendingPurchase) return 'review';
      if (input.reviewAttempted || !input.hasStorePrice) return 'review';
      if (latestResultIndex(input.historySignatures) < 0) return 'review';
      return input.canOpen ? 'paywall' : 'wait';
    },
    markSeen() {
      if (seen) return;
      seen = true;
      eligible = false;
      save('seen');
    },
  };
}
