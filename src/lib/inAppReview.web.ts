import { Linking } from 'react-native';
import { GOOGLE_PLAY_URL } from './homeContent';
import { trackGrowthEvent } from './growth';
import type { HistoryEntry } from './history';

const noop = () => undefined;
const interaction = Object.assign(noop, { reset: noop });
export interface FirstRunPaywallOpener { canOpen: () => boolean; open: () => void }
export function notePaywallOpened(_automatic: boolean): void {}
export function noteAutomaticPaywallClosed(): void {}
export function getFirstRunResult(): HistoryEntry | null { return null; }
export function useReviewModalGuard(_isOpen: boolean): void {}
export async function initInAppReview(): Promise<void> {}
export async function requestReviewWhenIdle(_isIdle: () => boolean, _source?: string): Promise<void> {}
export function scheduleWorkbenchReviewCheck(_source?: string, _delayMs?: number, _firstRun?: FirstRunPaywallOpener): void {}
export function useReviewOnSuccessfulCalc(_signature: string | null, _status: string | null | undefined): (() => void) & { reset(): void } { return interaction; }
export async function openPlayStoreListing(source = 'manual'): Promise<boolean> {
  try {
    await Linking.openURL(GOOGLE_PLAY_URL);
    trackGrowthEvent('review_store_open', { source });
    return true;
  } catch { return false; }
}
