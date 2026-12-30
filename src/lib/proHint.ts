import { useEffect, useSyncExternalStore } from 'react';
import { useProAccess } from './proStore';
import { proHintGate } from './proHintState';
import { reviewSignature } from './reviewCoordinator';

/** 只有已稳定的新计算且当前页面可展示时才显示介绍。 */
export function useProHint(signature: string | null, enabled: boolean): { visible: boolean; dismiss: () => void } {
  useSyncExternalStore(proHintGate.subscribe, proHintGate.getSnapshot, proHintGate.getSnapshot);
  const key = signature ? reviewSignature(signature) : null;
  const pro = useProAccess();
  const visible = proHintGate.isVisible(key, enabled && pro.entitlementLoaded && pro.initialized &&
    pro.access === 'locked' && !pro.pendingPurchase && pro.phase === 'idle');
  useEffect(() => {
    if (visible && key) proHintGate.markVisible(key);
  }, [visible, key]);
  useEffect(() => {
    if (key) return () => proHintGate.leaveResult(key);
  }, [key]);
  return { visible, dismiss: proHintGate.dismiss };
}
