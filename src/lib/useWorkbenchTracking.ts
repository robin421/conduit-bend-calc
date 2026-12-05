/**
 * 工作台统一交互追踪辅助 Hook：
 * 1. 当用户在顶部全局弯管器胶囊（BenderQuickSheet）中切换了弯管器时，自动标记当前页为 userTouched
 *    并通知好评计数器，避免出现“结果变了却没进历史、没报 calculation_completed”的漏记；
 * 2. 当有效计算稳定 1000ms 后自动记录弯形使用频次（供顶部 Tab 智能引导排序使用，按物理签名去重）。
 */

import { useEffect, useRef } from 'react';

import { recordBendTabUsage } from './bendTabOrderStore';
import type { BendWorkbenchRoute } from './lastBendStore';

export function useWorkbenchTracking(params: {
  route: BendWorkbenchRoute;
  focused: boolean;
  specKeyValue: string;
  activeSignature: string | null;
  onUserTouched: () => void;
  onReviewInteraction: () => void;
}): void {
  const {
    route,
    focused,
    specKeyValue,
    activeSignature,
    onUserTouched,
    onReviewInteraction,
  } = params;

  const prevSpecKeyRef = useRef<string>(specKeyValue);
  const onUserTouchedRef = useRef(onUserTouched);
  const onReviewRef = useRef(onReviewInteraction);
  onUserTouchedRef.current = onUserTouched;
  onReviewRef.current = onReviewInteraction;

  // 监测全局弯管器切换：如果当前页聚焦且 specKey 发生真实变化，视作用户主动计算输入
  useEffect(() => {
    if (prevSpecKeyRef.current !== specKeyValue) {
      prevSpecKeyRef.current = specKeyValue;
      if (focused) {
        onUserTouchedRef.current();
        onReviewRef.current();
      }
    }
  }, [focused, specKeyValue]);

  // 有效计算稳定 1000ms 后累加该弯形使用频次（防误点与输入中途刷分）
  useEffect(() => {
    if (!focused || !activeSignature) return;
    const timer = setTimeout(() => {
      recordBendTabUsage(route, activeSignature);
    }, 1000);
    return () => clearTimeout(timer);
  }, [activeSignature, focused, route]);
}
