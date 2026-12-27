import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * 订阅系统“减少动画”无障碍开关（Reduce Motion），供所有导航过场、抽屉、弹窗与底栏共用。
 */
export function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(Boolean(enabled));
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  return reduceMotion;
}
