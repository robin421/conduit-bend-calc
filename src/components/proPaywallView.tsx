import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useI18n, type TranslationKey } from '../i18n';
import {
  purchaseMessageKey, SKU_UNAVAILABLE_MESSAGE, storeFailureKind,
  type BillingResponseName, type SkuFailureReason, type StoreFailureKind,
} from '../lib/iap';
import type { PendingCalibrationDraft } from '../lib/pendingCalibrationDraftStore';
import type { PlanComparison } from '../lib/proPass';
import type { ProPlan } from '../lib/proStore';
import { purchaseBusy, type ProIntent, type ProScene, type PurchasePhase } from '../lib/proFlow';
import { formatLength, type UnitSystem } from '../lib/units';
import { useTheme } from '../theme';
import BigButton from './bigButton';
import PaywallPlanPicker from './paywallPlanPicker';
import {
  BenderDialIcon, BendRulerIcon, CheckIcon, ChevronDownIcon, CloseIcon,
  HistoryIcon, OffsetIcon, WrenchIcon,
} from './toolIcons';

export interface ProPaywallViewProps {
  scene: ProScene;
  intent: ProIntent;
  phase: PurchasePhase;
  unlocked: boolean;
  price: string | null;
  passPrice?: string | null;
  planComparison?: PlanComparison | null;
  plan: ProPlan | null;
  onPlanSelect(plan: ProPlan): void;
  onPass?: boolean;
  returnsOnly?: boolean;
  offset?: { height: string; angle: number } | null;
  failureReason?: SkuFailureReason | null;
  billingResponse?: BillingResponseName | null;
  isWeb?: boolean;
  error?: string | null;
  continuing?: boolean;
  checking?: boolean;
  topInset?: number;
  bottomInset?: number;
  unit?: UnitSystem;
  calibrationDraft?: PendingCalibrationDraft | null;
  totalHistoryCount?: number;
  onTryFreeCalibration?(): void;
  onBuy(): void;
  onRestore(): void;
  onRetry(): void;
  onContinue(): void;
  onClose(action: 'close' | 'keep_free'): void;
  onDetailsOpen?(section: 'features' | 'faq'): void;
}

const STORE_FAILURE_KEYS: Record<StoreFailureKind, TranslationKey> = {
  network: 'paywall.storeUnavailable.connection',
  account: 'paywall.storeUnavailable.account',
  update_store: 'paywall.storeUnavailable.updateStore',
  unsupported_device: 'paywall.storeUnavailable.billingUnsupported',
  product_missing: 'paywall.storeUnavailable.productEmpty',
  generic: 'paywall.storeUnavailableCaption',
};

const CONTINUE_KEYS: Record<ProIntent['kind'], TranslationKey> = {
  angle_compare: 'paywall.continue.offset',
  calibration: 'paywall.continue.calibration',
  feasibility: 'paywall.continue.feasibility',
  history: 'paywall.continue.history',
  export: 'paywall.continue.export',
  bender: 'paywall.continue.bender',
};

const FEATURES = ['paywall.feature.angles', 'paywall.feature.bender', 'paywall.feature.space', 'paywall.feature.history'] as const;
const FAQ = [
  ['paywall.faq1.q', 'paywall.faqPlans.a'],
  ['paywall.faqPassEnd.q', 'paywall.faqPassEnd.a'],
  ['paywall.faq2.q', 'paywall.freeLine'],
  ['paywall.faq3.q', 'paywall.faq3.a'],
  ['paywall.faq4.q', 'paywall.faq4.a'],
] as const;

function Disclosure({ label, children, onOpen }: { label: string; children: React.ReactNode; onOpen(): void }) {
  const { colors: c } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => { if (!open) onOpen(); setOpen(!open); }} style={styles.disclosure}>
        <Text style={[styles.link, { flex: 1, color: c.textPrimary }]}>{label}</Text>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
          <ChevronDownIcon color={c.textSecondary} size={19} />
        </View>
      </Pressable>
      {open && <View style={styles.details}>{children}</View>}
    </View>
  );
}

function TaskHeader(props: ProPaywallViewProps) {
  const { colors: c } = useTheme();
  const { t } = useI18n();
  const { intent, offset, calibrationDraft: draft, unit = 'fractional', unlocked } = props;
  const count = props.totalHistoryCount ?? 0;
  let title = t('paywall.overview');
  let body = t('paywall.overviewBody');
  let context: string | null = null;
  let Icon = BendRulerIcon;
  if (props.scene !== 'overview') {
    switch (intent.kind) {
      case 'angle_compare':
        Icon = OffsetIcon;
        title = t('paywall.compare');
        body = t('paywall.compareBody');
        context = offset ? t('paywall.currentOffset', offset) : t('paywall.missingOffset');
        break;
      case 'calibration':
        Icon = BenderDialIcon;
        title = t('paywall.calibrate');
        body = t('paywall.calibrateBody');
        if (draft) context = t('paywall.calibratePair', {
          base: formatLength(draft.baseTakeUp, unit), actual: formatLength(draft.measuredTakeUp, unit),
        });
        break;
      case 'bender':
        Icon = WrenchIcon;
        title = t('paywall.ownBender.title');
        body = t('paywall.ownBender.subtitle');
        break;
      case 'feasibility':
        title = t('paywall.scene.feasibility.title');
        body = t('paywall.tightBody');
        break;
      case 'export':
      case 'history':
        Icon = HistoryIcon;
        title = t(intent.kind === 'export' ? 'paywall.share' : 'paywall.scene.history.title');
        body = t('paywall.historyBody');
        if (count > 10 && !unlocked) context = t('paywall.historyHiddenTitle', { total: count, hidden: count - 10 });
        break;
    }
  }
  if (unlocked) {
    Icon = CheckIcon;
    title = t(props.phase === 'restored' ? 'paywall.unlockedRestoredTitle' : 'paywall.unlockedReadyTitle');
    body = t(props.onPass ? 'paywall.passActive' : 'paywall.lifetimeActive');
  }
  return (
    <View style={[styles.hero, { backgroundColor: c.resultBackground }]}>
      <View style={styles.brand}>
        <Icon size={25} color={c.accent} />
        <Text style={[styles.brandText, { color: c.resultText }]}>Conduit Bend Calc <Text style={{ color: c.accent }}>PRO</Text></Text>
        <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel={t('paywall.closeA11y')} onPress={() => props.onClose('close')}>
          <CloseIcon size={24} color={c.resultText} />
        </Pressable>
      </View>
      {context && <Text style={[styles.context, { color: c.accent }]}>{context}</Text>}
      <Text accessibilityRole="header" style={[styles.title, { color: c.resultText }]}>{title}</Text>
      <Text style={[styles.body, { color: c.resultLabel }]}>{body}</Text>
    </View>
  );
}

/** 单一滚动面承载购买、恢复和免费退出，窄屏与放大字体时不覆盖内容。 */
export default function ProPaywallView(props: ProPaywallViewProps) {
  const { t } = useI18n();
  const { colors: c } = useTheme();
  const { phase, unlocked, plan, price, passPrice, isWeb, offset, intent, calibrationDraft } = props;
  const disabled = purchaseBusy(phase) || Boolean(props.continuing || props.checking);
  const waiting = phase === 'pending' || phase === 'purchasing';
  const status = phase === 'pending' ? t('paywall.statusPending')
    : phase === 'purchasing' ? t('paywall.statusPurchasing')
    : phase === 'restoring' ? t('paywall.statusRestoring')
    : phase === 'loading' ? t('paywall.statusLoading') : null;
  const selectedPrice = plan === 'pass' ? passPrice : plan === 'lifetime' ? price : null;
  const errorKey = purchaseMessageKey(props.error);
  const error = props.error === SKU_UNAVAILABLE_MESSAGE && !price && !passPrice
    ? null : errorKey ? t(errorKey) : props.error;
  const storeIssue = props.failureReason
    ? t(STORE_FAILURE_KEYS[storeFailureKind(props.failureReason, props.billingResponse)])
    : t('paywall.storeUnavailableCaption');
  const next = props.returnsOnly ? t('keypad.done')
    : intent.kind === 'angle_compare' && offset ? t('paywall.continue.compare', { height: offset.height })
    : intent.kind === 'calibration' && calibrationDraft
      ? t('paywall.continue.saveAndApplyDraft', { name: calibrationDraft.profileName })
      : t(CONTINUE_KEYS[intent.kind]);
  return (
    <View style={{ flex: 1, backgroundColor: c.resultBackground, paddingTop: props.topInset ?? 0 }}>
      <ScrollView style={{ backgroundColor: c.card }} contentContainerStyle={{ paddingBottom: Math.max(20, props.bottomInset ?? 0) }}
        keyboardShouldPersistTaps="handled">
        <TaskHeader {...props} />
        <View style={styles.wrap}>
          {status && !unlocked && (
            <View accessibilityLiveRegion="polite" style={styles.status}>
              {phase !== 'pending' && <ActivityIndicator color={c.accentText} />}
              <Text style={[styles.caption, { color: c.textSecondary, flexShrink: 1 }]}>{status}</Text>
            </View>
          )}
          {!!error && <Text accessibilityLiveRegion="polite" style={[styles.caption, { color: c.error }]}>{error}</Text>}
          {unlocked ? (
            <BigButton variant="accent" title={props.continuing ? t('paywall.openingTask') : next}
              disabled={props.continuing} onPress={props.onContinue} />
          ) : isWeb ? (
            <BigButton variant="accent" title={t('paywall.getAndroidApp')} onPress={props.onBuy} />
          ) : waiting ? (
            <BigButton variant="secondary" title={props.checking ? t('paywall.checkingPurchase') : t('paywall.checkPurchaseStatus')}
              disabled={props.checking} onPress={props.onRetry} />
          ) : price || passPrice ? (
            <>
              <PaywallPlanPicker selected={plan} lifetimePrice={price} passPrice={passPrice ?? null}
                disabled={disabled} onSelect={props.onPlanSelect} />
              {props.planComparison && price && passPrice && (
                <Text style={[styles.caption, { color: c.textPrimary }]}>
                  {t('paywall.plan.extra', { price: props.planComparison.lifetimeExtra })}
                </Text>
              )}
              <BigButton variant="accent" disabled={disabled || !selectedPrice}
                title={selectedPrice ? t(plan === 'pass' ? 'paywall.plan.buyPass' : 'paywall.plan.buyLifetime',
                  { price: selectedPrice }) : t('paywall.choosePlan')} onPress={props.onBuy} />
            </>
          ) : !status ? (
            <>
              <Text accessibilityLiveRegion="polite" style={[styles.caption, { color: c.textSecondary }]}>{storeIssue}</Text>
              <BigButton variant="secondary" disabled={props.checking} onPress={props.onRetry}
                title={props.checking ? t('paywall.loadingPrice') : t('paywall.retryStore')} />
            </>
          ) : null}
          {!unlocked && (
            <>
              <View style={styles.secondary}>
                <Pressable accessibilityRole="button" style={styles.action} onPress={() => props.onClose('keep_free')}>
                  <Text style={[styles.link, { color: c.primaryText }]}>{t('paywall.keepUsingFree')}</Text>
                </Pressable>
                {!isWeb && !waiting && (
                  <Pressable accessibilityRole="button" disabled={disabled} style={styles.action} onPress={props.onRestore}>
                    <Text style={[styles.link, { color: disabled ? c.textSecondary : c.primaryText }]}>{t('paywall.restorePurchase')}</Text>
                  </Pressable>
                )}
              </View>
              <Text style={[styles.caption, { color: c.textSecondary }]}>{t('paywall.freeLine')}</Text>
              {props.scene === 'calibration' && intent.kind === 'calibration' && !calibrationDraft && props.onTryFreeCalibration && !waiting && (
                <BigButton variant="secondary" title={t('paywall.actionTryFree')} onPress={props.onTryFreeCalibration} disabled={disabled} />
              )}
            </>
          )}
          <View>
            <Disclosure label={t('paywall.all')} onOpen={() => props.onDetailsOpen?.('features')}>
              {FEATURES.map(key => (
                <View key={key} style={styles.feature}>
                  <CheckIcon size={18} color={c.success} />
                  <Text style={[styles.body, { flex: 1, color: c.textPrimary }]}>{t(key)}</Text>
                </View>
              ))}
            </Disclosure>
            <Disclosure label={t('paywall.faqHeading')} onOpen={() => props.onDetailsOpen?.('faq')}>
              {FAQ.map(([q, a]) => (
                <View key={q} style={{ gap: 5 }}>
                  <Text style={[styles.link, { color: c.textPrimary }]}>{t(q)}</Text>
                  <Text style={[styles.body, { color: c.textSecondary }]}>{t(a)}</Text>
                </View>
              ))}
            </Disclosure>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 22, gap: 10 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandText: { fontSize: 15, fontWeight: '700', flex: 1 },
  close: { width: 48, height: 48, marginRight: -10, justifyContent: 'center', alignItems: 'center' },
  context: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  title: { fontSize: 27, fontWeight: '700', letterSpacing: -0.45 },
  body: { fontSize: 15, lineHeight: 22 },
  wrap: { width: '100%', alignSelf: 'center', maxWidth: 540, padding: 18, gap: 12 },
  status: { flexDirection: 'row', gap: 10, justifyContent: 'center', alignItems: 'center' },
  caption: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  secondary: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-evenly' },
  action: { paddingHorizontal: 8, minHeight: 48, justifyContent: 'center' },
  link: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  disclosure: { minHeight: 52, flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 9 },
  details: { gap: 14, paddingBottom: 18 },
  feature: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
});
