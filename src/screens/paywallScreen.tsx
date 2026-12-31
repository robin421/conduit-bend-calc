import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ProPaywallView from '../components/proPaywallView';
import { useI18n } from '../i18n';
import { requestBenderListReopen, shouldReturnToBenderList } from '../lib/benderListEntry';
import { PRO_SKU } from '../lib/iap';
import { offsetContext, paywallOffer } from '../lib/paywallOffer';
import { peekOffsetInputs } from '../lib/screenMemory';
import { PRO_PASS_SKU } from '../lib/proPass';
import {
  buyPro,
  clearProError,
  getCurrentProState,
  refreshProIap,
  restorePro,
  useProAccess,
  type ProAccessState,
  type ProPlan,
} from '../lib/proStore';
import { GOOGLE_PLAY_URL } from '../lib/homeContent';
import { logAmplitudeEvent } from '../lib/amplitude';
import { trackEvent } from '../lib/analytics';
import { trackGrowthEvent } from '../lib/growth';
import { getCachedHistory, loadHistory } from '../lib/history';
import {
  getCachedPendingCalibrationDraft,
  isPendingCalibrationDraftLoaded,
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
import { suspendSessionPrompts } from '../lib/inAppReview';
import { createProActionGuard, paywallActionError, type ProAction } from '../lib/proActionGuard';
import {
  buildPaywallBuyTapParams,
  buildPaywallDismissParams,
  buildPaywallPriceStatusParams,
  buildPaywallRetryTapParams,
  buildPaywallSkuLoadedParams,
  buildPaywallViewedExtra,
  createPaywallImpressions,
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
  // 通行证用户来升级时，只有买断才算完成。
  const upgrading = entryPoint === 'pass_upgrade';
  const accessFor = (current: ProAccessState) =>
    upgrading ? (current.plan === 'lifetime' ? 'unlocked' : 'locked') : current.access;
  const unlocked = accessFor(state) === 'unlocked';
  // 续买或升级后没有要接着做的任务，回到原来的页面就好。
  const returnsOnly = upgrading || entryPoint === 'pass_expired' || entryPoint === 'settings';
  const [plan, setPlan] = useState<ProPlan | null>(null);
  const scene: ProScene = returnsOnly ? 'overview' : sceneForIntent(intent);
  const offer = paywallOffer(state, upgrading, plan);
  const { productId } = offer;
  // 记住用户首次看到的默认选项。重查时若该商品消失，必须手动重选。
  useEffect(() => {
    if (!plan && offer.selected) setPlan(offer.selected);
  }, [plan, offer.selected]);
  const offset = intent.kind === 'angle_compare' ? offsetContext(peekOffsetInputs(), unit) : null;
  const [actions, setActions] = useState<ReadonlySet<ProAction>>(new Set());
  const [lastAction, setLastAction] = useState<ProAction | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [calibrationDraft, setCalibrationDraft] = useState<PendingCalibrationDraft | null>(() =>
    getCachedPendingCalibrationDraft(),
  );
  // 首帧就用已读好的条数，否则标题会先显示通用文案再换成历史文案。
  const [totalHistoryCount, setTotalHistoryCount] = useState(() => getCachedHistory()?.length ?? 0);

  const running = useRef(createProActionGuard());
  const impressionRef = useRef(false);
  const dismissedRef = useRef(false);
  const impressions = useRef(createPaywallImpressions());
  const storeCancelled = useRef(false);
  const skuLoadedReportedRef = useRef(false);
  const sawPendingOrUnknownRef = useRef(isPaywallSkuPending(getCurrentProState()));
  const sceneRef = useRef<ProScene>(scene);
  sceneRef.current = scene;
  // 冷启动尚未读到本地记录时，省略未知维度，避免把未加载误报为没有草稿或历史。
  const hasPersonalDataRef = useRef<boolean | undefined>(
    isPendingCalibrationDraftLoaded() ? Boolean(calibrationDraft) : undefined,
  );
  const hasHiddenHistoryRef = useRef<boolean | undefined>(
    getCachedHistory() === null ? undefined : totalHistoryCount > 10,
  );
  const checkoutStartedHere = useRef(false);
  const taskIdRef = useRef<string | undefined>(route.params?.pendingTaskId);
  const openedAtRef = useRef(Date.now());
  const awaitingAutoRetryRef = useRef(false);
  const previousPhaseRef = useRef(state.phase);

  const contextParams = () => paywallContextParams({ source, scene: sceneRef.current, entryPoint });

  useEffect(() => {
    suspendSessionPrompts();
  }, []);

  useEffect(() => {
    let active = true;
    // 首次渲染即记入口，避免快速退出漏报，或取价先于页面展示入队。
    if (!impressionRef.current) {
      impressionRef.current = true;
      const current = getCurrentProState();
      if (accessFor(current) !== 'unlocked' && !current.pendingPurchase) {
        trackGrowthEvent('pro_paywall_viewed', {
          ...contextParams(),
          ...buildPaywallViewedExtra({
            scene: sceneRef.current, skuAvailability: current.skuAvailability,
            productPrice: current.lifetimePriceAvailable ? current.productPrice : null,
            hasPersonalData: hasPersonalDataRef.current,
            hasHiddenHistory: hasHiddenHistoryRef.current,
          }),
        });
      }
    }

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
    });

    if (Platform.OS !== 'web') {
      const openedAt = Date.now();
      const atOpen = getCurrentProState();
      const settled = atOpen.initialized && atOpen.phase !== 'loading' && atOpen.lifetimePriceAvailable && (upgrading || atOpen.passPriceAvailable)
        ? Promise.resolve()
        // refreshProIap 会复用正在进行的启动加载；加载内含超时，保证一定会结束。
        : refreshProIap().catch(() => undefined);
      void settled.then(() => { if (active) reportPriceStatus('open', openedAt); });
    }

    return () => {
      active = false;
    };
  }, [source]);

  useEffect(() => {
    const displayed = Platform.OS === 'android' && navigation.isFocused() && !unlocked &&
      !state.pendingPurchase && state.phase !== 'pending' && state.phase !== 'purchasing';
    const params = impressions.current.plans(offer, Boolean(state.planComparison), displayed);
    if (params) trackGrowthEvent('pro_plans_presented', { ...contextParams(), ...params });
  }, [offer.shown, offer.selected, state.planComparison, state.pendingPurchase, state.phase, unlocked, navigation]);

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
      from_cache: false,
      plans_shown: paywallOffer(snapshot, upgrading, null).shown,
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
      if (shouldEmitPaywallDismiss({ alreadyDismissed: dismissedRef.current, access: accessFor(current) })) {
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
            action: storeCancelled.current ? 'store_cancelled' : 'back',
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

  /** 记下买完后要接着做的事；页面已经离开时返回 false，不再继续。 */
  async function beginTask(): Promise<boolean> {
    if (returnsOnly) return true;
    if (getCurrentProState().pendingPurchase) return false;
    const { task, persisted } = beginPendingProTask(intent);
    taskIdRef.current = task.id;
    await persisted;
    if (navigation.isFocused()) return true;
    await clearPendingProTask(task.id);
    return false;
  }

  async function dropTask(): Promise<void> {
    if (taskIdRef.current && !returnsOnly) await clearPendingProTask(taskIdRef.current);
  }

  function leave(): void {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('CalcHome');
  }

  async function perform(kind: ProAction): Promise<void> {
    if (!running.current.begin(kind)) return;
    setActions(running.current.snapshot());
    let failed = false;
    setLastAction(kind);
    setLocalError(null);
    try {
      if (kind === 'continue' && returnsOnly) {
        leave();
      } else if (kind === 'continue') {
        await continueProTask(navigation, intent, taskIdRef.current, contextParams());
      } else if (kind === 'buy' && Platform.OS === 'web') {
        trackEvent('google_play_click', { source: 'pro_preview', scene });
        logAmplitudeEvent('google_play_cta_clicked', { source: 'pro_preview', scene, cta_placement: 'paywall' });
        await Linking.openURL(GOOGLE_PLAY_URL);
      } else if (kind === 'buy') {
        if (!productId || !offer.price) return;
        clearProError();
        if (!await beginTask()) return;
        awaitingAutoRetryRef.current = false;
        checkoutStartedHere.current = true;
        const result = await buyPro(contextParams(), productId, offer.price);
        if (!result.ok && !getCurrentProState().pendingPurchase && getCurrentProState().access !== 'unlocked') await dropTask();
      } else if (kind === 'restore') {
        clearProError();
        if (!await beginTask()) return;
        const result = await restorePro(contextParams());
        if (!result.found) {
          setLocalError(result.message);
          await dropTask();
        }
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

  // 用户在商店取消时，直接回到付费页下方的计算或草稿。
  useEffect(() => {
    if (!checkoutStartedHere.current) return;
    if (state.phase === 'purchased' || state.phase === 'error') checkoutStartedHere.current = false;
    if (state.phase !== 'cancelled' || !navigation.isFocused()) return;
    checkoutStartedHere.current = false;
    storeCancelled.current = true;
    void dropTask();
    clearProError();
    leave();
  }, [state.phase, navigation]);

  return <ProPaywallView
    scene={scene}
    intent={intent}
    unit={unit}
    calibrationDraft={calibrationDraft}
    totalHistoryCount={totalHistoryCount}
    phase={state.pendingPurchase ? 'pending' : actions.has('buy') && state.phase === 'idle' ? 'loading' : state.phase}
    unlocked={unlocked}
    onPass={state.plan === 'pass'}
    returnsOnly={returnsOnly}
    offset={offset}
    price={offer.lifetime}
    passPrice={offer.pass}
    planComparison={offer.shown === 'both' ? state.planComparison : null}
    plan={offer.selected}
    onPlanSelect={(next) => {
      setPlan(next);
      if (offer.selected === next) return;
      trackGrowthEvent('pro_plan_selected', {
        ...contextParams(), product_id: next === 'pass' ? PRO_PASS_SKU : PRO_SKU,
      });
    }}
    failureReason={state.skuFailureReason}
    billingResponse={state.skuBillingResponse}
    error={paywallActionError(state, lastAction, localError)}
    isWeb={Platform.OS === 'web'}
    continuing={actions.has('continue')}
    checking={actions.has('retry')}
    topInset={insets.top}
    bottomInset={insets.bottom}
    onTryFreeCalibration={() => {
      trackGrowthEvent('pro_paywall_demo_interacted', {
        ...contextParams(),
        scene: 'calibration',
        action: 'try_free_cta',
      });
      navigation.navigate('GuidedCalibration', { entrySource: 'paywall_try_free' });
    }}
    onBuy={() => {
      if (Platform.OS === 'web') { void perform('buy'); return; }
      if (!productId || !offer.price || running.current.snapshot().size) return;
      const current = getCurrentProState();
      trackGrowthEvent(
        'pro_buy_tapped',
        {
          ...buildPaywallBuyTapParams({
            source,
            scene,
            skuAvailability: current.skuAvailability,
            productPrice: offer.price,
            productId,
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
    onDetailsOpen={(section) => {
      if (unlocked) return;
      const params = impressions.current.details(section);
      if (params) trackGrowthEvent('pro_details_opened', { ...contextParams(), ...params });
    }}
    onClose={(action) => {
      const current = getCurrentProState();
      if (shouldEmitPaywallDismiss({ alreadyDismissed: dismissedRef.current, access: accessFor(current) })) {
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
            ...contextParams(), action,
          },
        );
      }
      leave();
    }}
  />;
}
