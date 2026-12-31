import { logAmplitudeEvent } from './amplitude';
import { logFirebaseGrowthEvent } from './firebase';
import type { GrowthEvent, GrowthEventParams } from './growthEvents';

export function trackGrowthEvent(name: GrowthEvent, params: GrowthEventParams = {}): void {
  const event = name.startsWith('pro_') || name.startsWith('offset_compare_') || name.startsWith('review_request_')
    ? { ...params, pro_experience: 'task_v1' as const }
    : params;
  logFirebaseGrowthEvent(name, event);
  logAmplitudeEvent(name, { ...event });
}
