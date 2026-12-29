import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ProPaywallView from '../components/proPaywallView';
import { useI18n } from '../i18n';
import { requestBenderListReopen, shouldReturnToBenderList } from '../lib/benderListEntry';
import { resolveDisplayPrice } from '../lib/iap';
import { buyPro, clearProError, getCurrentProState, refreshProIap, restorePro, useProAccess } from '../lib/proStore';
import { GOOGLE_PLAY_URL } from '../lib/homeContent';
import { logAmplitudeEvent } from '../lib/amplitude';
import { trackEvent } from '../lib/analytics';
import { trackGrowthEvent } from '../lib/growth';
import { logFirebaseProPaywallViewed } from '../lib/firebase';
import { getCachedHistory, loadHistory } from '../lib/history';
import {
  getCachedPendingCalibrationDraft,
  loadPendingCalibrationDraft,
  type PendingCalibrationDraft,
} from '../lib/pendingCalibrationDraftStore';
import {
  normalizeProSource,
  proIntentForSource,
  resolveProEntryPoint,
  sceneForIntent,
  shouldOpenBenderFormAfterPurchase,
  type ProScene,
} from '../lib/proFlow';
import { beginPendingProTask, clearPendingProTask } from '../lib/pendingProIntent';
import { continueProTask } from '../lib/proContinuation';
import { useUnitSystem } from '../lib/unitStore';
import { noteAutomaticPaywallClosed, notePaywallOpened } from '../lib/inAppReview';
import { createProActionGuard, type ProAction } from '../lib/proActionGuard';
import {
  buildPaywallBuyTapParams,
  buildPaywallDismissParams,
  buildPaywallPriceStatusParams,
  buildPaywallRetryTapParams,
  buildPaywallSkuLoadedParams,
  buildPaywallViewedExtra,
  isAwaitingAutoRetry,
  isPaywallSkuPending,
  paywallContextParams,
  shouldEmitPaywallDismiss,
  shouldEmitPaywallSkuLoaded,
  type PaywallPriceAction,
} from '../lib/paywallTelemetry';
import type { CalcStackParamList } from '../navigation/calcStack';
import type { RootTabParamList } from '../navigation/rootTabs';

type Props = NativeStackScreenProps<CalcStackParamList, 'Paywall'>;

export default function PaywallScreen({ route, navigation }: Props) {
  const { t } = useI18n();
  const state = useProAccess();
  const insets = useSafeAreaInsets();
  const { unit } = useUnitSystem();
  const source = normalizeProSource(route.params?.triggerSource ?? 'direct');
  const entryPoint = resolveProEntryPoint(route.params?.entryPoint, route.params?.triggerSource);
  const returnToBenderList = route.params?.returnToBenderList;
  const intent = route.params?.intent ?? proIntentForSource(source);
  const [scene, setScene] = useState<ProScene>(() => sceneForIntent(intent));
  const [actions, setActions] = useState<ReadonlySet<ProAction>>(new Set());
  const [localError, setLocalError] = useState<string | null>(null);
  const [calibrationDraft, setCalibrationDraft] = useState<PendingCalibrationDraft | null>(() =>
    getCachedPendingCalibrationDraft(),
  );
  // 首帧就用已读好的条数，否则标题会先显示通用文案再换成历史文案。
  const [totalHistoryCount, setTotalHistoryCount] = useState(() => getCachedHistory()?.length ?? 0);

  const running = useRef(createProActionGuard());
  const impressionRef = useRef(false);
  const dismissedRef = useRef(false);
  const skuLoadedReportedRef = useRef(false);
  const sawPendingOrUnknownRef = useRef(isPaywallSkuPending(getCurrentProState()));
  const sceneRef = useRef<ProScene>(scene);
  sceneRef.current = scene;
  const hasPersonalDataRef = useRef<boolean>(Boolean(calibrationDraft));
  hasPersonalDataRef.current = Boolean(calibrationDraft);
  const hasHiddenHistoryRef = useRef<boolean>(totalHistoryCount > 10);
  hasHiddenHistoryRef.current = totalHistoryCount > 10;
  const taskIdRef = useRef<string | undefined>(route.params?.pendingTaskId);
  const openedAtRef = useRef(Date.now());
  const awaitingAutoRetryRef = useRef(false);
  const previousPhaseRef = useRef(state.phase);

  const contextParams = () => paywallContextParams({ source, scene: sceneRef.current, entryPoint });

  useEffect(() => {
    const automatic = entryPoint === 'first_run';
    notePaywallOpened(automatic);
    return () => { if (automatic) noteAutomaticPaywallClosed(); };
  }, [entryPoint]);

  useEffect(() => {
    let active = true;

    void Promise.all([
      loadPendingCalibrationDraft().catch(() => null),
      loadHistory().catch(() => []),
    ]).then(([draft, historyEntries]) => {
      if (!active) return;
      const historyCount = historyEntries.length;
      const hasPersonalData = Boolean(draft);
      const hasHiddenHistory = historyCount > 10;
      hasPersonalDataRef.current = hasPersonalData;
      hasHiddenHistoryRef.current = hasHiddenHistory;
      setCalibrationDraft(draft);
      setTotalHistoryCount(historyCount);

      if (!impressionRef.current) {
        const current = getCurrentProState();
        impressionRef.current = true;
        logFirebaseProPaywallViewed(
          source,
          {
            ...buildPaywallViewedExtra({
              scene: sceneRef.current,
              skuAvailability: current.skuAvailability,
              productPrice: current.productPrice,
              hasPersonalData,
              hasHiddenHistory,
            }),
            entry_point: entryPoint,
          },
        );
        trackEvent('pro_paywall_viewed', { trigger_source: source });
      }
    });

    if (Platform.OS !== 'web') {
      const openedAt = Date.now();
      const atOpen = getCurrentProState();
      const settled = atOpen.initialized && atOpen.phase !== 'loading' && Boolean(atOpen.productPrice)
        ? Promise.resolve()
        // refreshProIap 会复用正在进行的启动加载；加载内含超时，保证一定会结束。
        : refreshProIap().catch(() => undefined);
      void settled.then(() => reportPriceStatus('open', openedAt));
    }

    return () => {
      active = false;
    };
  }, [source]);

  function reportPriceStatus(action: PaywallPriceAction, startedAt: number): void {
    const snapshot = getCurrentProState();
    awaitingAutoRetryRef.current = isAwaitingAutoRetry(snapshot);
    trackGrowthEvent('pro_paywall_price_status', {
      ...buildPaywallPriceStatusParams({
        source,
        scene: sceneRef.current,
        action,
        loadMs: Date.now() - startedAt,
        waitMs: Date.now() - openedAtRef.current,
        snapshot,
      }),
      ...contextParams(),
    });
  }

  // 打开或点重试时没拿到价格：后台自动重试拿到价格或用完次数后，再补报一次。
  useEffect(() => {
    if (!awaitingAutoRetryRef.current || isAwaitingAutoRetry(state)) return;
    reportPriceStatus('auto_retry', openedAtRef.current);
  }, [state]);

  // 为添加弯管器而买的，买成后直接进入添加页，不用再找入口。
  useEffect(() => {
    const previousPhase = previousPhaseRef.current;
    previousPhaseRef.current = state.phase;
    if (
      shouldOpenBenderFormAfterPurchase({ intent, previousPhase, phase: state.phase, access: state.access }) &&
      navigation.isFocused()
    ) {
      void perform('continue');
    }
  }, [state.phase, state.access]);

  // 从 Paywall 试测入口跳转校准后再返回时，刷新本地草稿与历史条数。
  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      void Promise.all([
        loadPendingCalibrationDraft().catch(() => null),
        loadHistory().catch(() => []),
      ]).then(([draft, historyEntries]) => {
        const historyCount = historyEntries.length;
        hasPersonalDataRef.current = Boolean(draft);
        hasHiddenHistoryRef.current = historyCount > 10;
        setCalibrationDraft(draft);
        setTotalHistoryCount(historyCount);
      });
    });
    return unsubscribe;
  }, [navigation]);

  useEffect(() => {
    if (state.phase === 'loading' || state.skuAvailability === 'unknown') {
      sawPendingOrUnknownRef.current = true;
      return;
    }
    if (
      shouldEmitPaywallSkuLoaded({
        alreadyReported: skuLoadedReportedRef.current,
        sawPendingOrUnknown: sawPendingOrUnknownRef.current,
        snapshot: state,
      })
    ) {
      skuLoadedReportedRef.current = true;
      trackGrowthEvent(
        'pro_paywall_sku_loaded',
        {
          ...buildPaywallSkuLoadedParams({
            source,
            scene: sceneRef.current,
            skuAvailability: state.skuAvailability,
            productPrice: state.productPrice,
          }),
          ...contextParams(),
        },
      );
    }
  }, [source, state]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      const current = getCurrentProState();
      if (shouldEmitPaywallDismiss({ alreadyDismissed: dismissedRef.current, access: current.access })) {
        dismissedRef.current = true;
        trackGrowthEvent(
          'pro_paywall_dismissed',
          {
            ...buildPaywallDismissParams({
              source,
              scene: sceneRef.current,
              skuAvailability: current.skuAvailability,
              dismissMethod: 'back',
              hasPersonalData: hasPersonalDataRef.current,
              hasHiddenHistory: hasHiddenHistoryRef.current,
            }),
            ...contextParams(),
          },
        );
      }
      if (
        returnToBenderList &&
        shouldReturnToBenderList({
          surface: returnToBenderList,
          access: current.access,
          actionType: event.data.action.type,
        })
      ) {
        requestBenderListReopen(returnToBenderList);
        if (Platform.OS === 'web' && returnToBenderList === 'settings') {
          // 网页的付费页压在 Bend 标签的栈里，返回只会露出计算器；等这次返回生效后切回设置页。
          const tabs = navigation.getParent<BottomTabNavigationProp<RootTabParamList>>();
          queueMicrotask(() => tabs?.navigate('Settings'));
        }
      }
    });
    return unsubscribe;
  }, [navigation, source, returnToBenderList]);

  async function perform(kind: ProAction): Promise<void> {
    if (!running.current.begin(kind)) return;
    setActions(running.current.snapshot());
    let failed = false;
    setLocalError(null);
    try {
      if (kind === 'continue') {
        await continueProTask(navigation, intent, taskIdRef.current, contextParams());
      } else if (kind === 'buy' && Platform.OS === 'web') {
        trackEvent('google_play_click', { source: 'pro_preview', scene });
        logAmplitudeEvent('google_play_cta_clicked', { source: 'pro_preview', scene, cta_placement: 'paywall' });
        await Linking.openURL(GOOGLE_PLAY_URL);
      } else if (kind === 'buy') {
        clearProError();
        const { task, persisted } = beginPendingProTask(intent);
        taskIdRef.current = task.id;
        await persisted;
        if (!navigation.isFocused()) { await clearPendingProTask(task.id); return; }
        awaitingAutoRetryRef.current = false;
        const result = await buyPro(contextParams());
        if (!result.ok && !getCurrentProState().pendingPurchase && getCurrentProState().access !== 'unlocked') await clearPendingProTask(task.id);
      } else if (kind === 'restore') {
        clearProError();
        const { task, persisted } = beginPendingProTask(intent);
        taskIdRef.current = task.id;
        await persisted;
        if (!navigation.isFocused()) { await clearPendingProTask(task.id); return; }
        const result = await restorePro(contextParams());
        if (!result.found) await clearPendingProTask(task.id);
      } else {
        clearProError();
        const startedAt = Date.now();
        awaitingAutoRetryRef.current = false;
        await refreshProIap();
        reportPriceStatus('retry', startedAt);
      }
    } catch (error) {
      failed = true;
      setLocalError(error instanceof Error ? error.message : t('paywall.actionError'));
    } finally {
      running.current.end(kind, failed);
      setActions(running.current.snapshot());
    }
  }

  const shown = resolveDisplayPrice(state);

  return <ProPaywallView
    scene={scene}
    intent={intent}
    unit={unit}
    calibrationDraft={calibrationDraft}
    totalHistoryCount={totalHistoryCount}
    phase={actions.has('buy') && state.phase === 'idle' ? 'loading' : state.phase}
    unlocked={state.access === 'unlocked'}
    price={shown.price}
    priceFromCache={shown.fromCache}
    failureReason={state.skuFailureReason}
    billingResponse={state.skuBillingResponse}
    error={localError ?? state.lastError}
    isWeb={Platform.OS === 'web'}
    continuing={actions.has('continue')}
    checking={actions.has('retry')}
    topInset={insets.top}
    bottomInset={insets.bottom}
    onSceneChange={(next) => { setScene(next); trackGrowthEvent('pro_preview_changed', { ...contextParams(), scene: next }); }}
    onDemoDeltaSelect={() => {
      trackGrowthEvent('pro_paywall_demo_interacted', {
        ...contextParams(),
        scene: 'calibration',
        action: 'delta_chip',
      });
    }}
    onTryFreeCalibration={() => {
      trackGrowthEvent('pro_paywall_demo_interacted', {
        ...contextParams(),
        scene: 'calibration',
        action: 'try_free_cta',
      });
      navigation.navigate('GuidedCalibration', { entrySource: 'paywall_try_free' });
    }}
    onBuy={() => {
      const current = getCurrentProState();
      trackGrowthEvent(
        'pro_buy_tapped',
        {
          ...buildPaywallBuyTapParams({
            source,
            scene,
            skuAvailability: current.skuAvailability,
            productPrice: current.productPrice,
            hasPersonalData: hasPersonalDataRef.current,
            hasHiddenHistory: hasHiddenHistoryRef.current,
          }),
          ...contextParams(),
        },
      );
      void perform('buy');
    }}
    onRestore={() => { void perform('restore'); }}
    onRetry={() => {
      const current = getCurrentProState();
      trackGrowthEvent(
        'pro_retry_tapped',
        {
          ...buildPaywallRetryTapParams({
            source,
            scene,
            skuAvailability: current.skuAvailability,
          }),
          ...contextParams(),
        },
      );
      void perform('retry');
    }}
    onContinue={() => { void perform('continue'); }}
    onClose={() => {
      const current = getCurrentProState();
      if (shouldEmitPaywallDismiss({ alreadyDismissed: dismissedRef.current, access: current.access })) {
        dismissedRef.current = true;
        trackGrowthEvent(
          'pro_paywall_dismissed',
          {
            ...buildPaywallDismissParams({
              source,
              scene,
              skuAvailability: current.skuAvailability,
              dismissMethod: 'button',
              hasPersonalData: hasPersonalDataRef.current,
              hasHiddenHistory: hasHiddenHistoryRef.current,
            }),
            ...contextParams(),
          },
        );
      }
      if (navigation.canGoBack()) navigation.goBack();
      else navigation.navigate('CalcHome');
    }}
  />;
}
