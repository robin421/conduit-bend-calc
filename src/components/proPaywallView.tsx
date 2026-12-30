import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { useI18n, type TranslationKey } from '../i18n';
import {
  purchaseMessageKey,
  SKU_UNAVAILABLE_MESSAGE,
  storeFailureKind,
  type BillingResponseName,
  type SkuFailureReason,
  type StoreFailureKind,
} from '../lib/iap';
import type { HistoryEntry } from '../lib/history';
import { formatSignedDelta, type PendingCalibrationDraft } from '../lib/pendingCalibrationDraftStore';
import type { PlanComparison } from '../lib/proPass';
import type { ProPlan } from '../lib/proStore';
import { paywallHeadline, purchaseBusy, type ProIntent, type ProScene, type PurchasePhase } from '../lib/proFlow';
import type { UnitSystem } from '../lib/units';
import { useTheme } from '../theme';
import BigButton from './bigButton';
import BottomSheetShell from './bottomSheetShell';
import PaywallPlanPicker from './paywallPlanPicker';
import PaywallResultHero from './paywallResultHero';
import {
  BanIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  RefreshCwIcon,
  WifiOffIcon,
} from './toolIcons';

import { PAYWALL_HERO_DATA_URI } from './paywallHeroImage';

export interface ProPaywallViewProps {
  scene: ProScene;
  intent: ProIntent;
  phase: PurchasePhase;
  unlocked: boolean;
  /** 要显示的价格；没有可显示的价格时为 null。 */
  price: string | null;
  /** 显示的是上次查到的价格：注明以结账页为准，点购买时会先重新查询。 */
  priceFromCache?: boolean;
  /** 30 天通行证价格；为 null 时只显示买断。 */
  passPrice?: string | null;
  planComparison?: PlanComparison | null;
  /** 首发价期间：2 月 1 日起的买断价。 */
  priceAfterLaunch?: string | null;
  plan?: ProPlan;
  onPlanSelect?(plan: ProPlan): void;
  /** 靠通行证解锁的，要说明 30 天后结束。 */
  onPass?: boolean;
  /** 买完直接回到原来的页面，没有后续任务。 */
  returnsOnly?: boolean;
  /** 自动弹出的首次付费页：用户刚算出的结果。 */
  firstRunResult?: HistoryEntry | null;
  /** 价格未加载的原因，决定提示文案。 */
  failureReason?: SkuFailureReason | null;
  /** 底层 Billing 响应码名称（用于区分商店不支持与普通断网）。 */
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
  onSceneChange(scene: ProScene): void;
  onDemoDeltaSelect?(): void;
  onTryFreeCalibration?(): void;
  onBuy(): void;
  onRestore(): void;
  onRetry(): void;
  onContinue(): void;
  onClose(): void;
}

const FAQ_KEYS: ReadonlyArray<readonly [TranslationKey, TranslationKey]> = [
  ['paywall.faq1.q', 'paywall.faq1.a'],
  ['paywall.faq2.q', 'paywall.faq2.a'],
  ['paywall.faq3.q', 'paywall.faq3.a'],
  ['paywall.faq4.q', 'paywall.faq4.a'],
];

/** 两种方案都在卖时，订阅问题要连通行证一起回答，并说清到期后会怎样。 */
const PLAN_FAQ_KEYS: typeof FAQ_KEYS = [
  ['paywall.faq1.q', 'paywall.faqPlans.a'],
  ['paywall.faqPassEnd.q', 'paywall.faqPassEnd.a'],
  ...FAQ_KEYS.slice(1),
];

const MATRIX_ROWS: ReadonlyArray<readonly [TranslationKey, TranslationKey, TranslationKey]> = [
  ['paywall.matrix.row1.label', 'paywall.matrix.row1.free', 'paywall.matrix.row1.pro'],
  ['paywall.matrix.row2.label', 'paywall.matrix.row2.free', 'paywall.matrix.row2.pro'],
  ['paywall.matrix.row3.label', 'paywall.matrix.row3.free', 'paywall.matrix.row3.pro'],
  ['paywall.matrix.row4.label', 'paywall.matrix.row4.free', 'paywall.matrix.row4.pro'],
];

const CONTINUE_KEYS: Record<ProIntent['kind'], TranslationKey> = {
  calibration: 'paywall.continue.calibration',
  feasibility: 'paywall.continue.feasibility',
  history: 'paywall.continue.history',
  export: 'paywall.continue.export',
  bender: 'paywall.continue.bender',
};

const STORE_FAILURE_KEYS: Record<StoreFailureKind, TranslationKey> = {
  network: 'paywall.storeUnavailable.connection',
  account: 'paywall.storeUnavailable.account',
  update_store: 'paywall.storeUnavailable.updateStore',
  unsupported_device: 'paywall.storeUnavailable.billingUnsupported',
  product_missing: 'paywall.storeUnavailable.productEmpty',
  generic: 'paywall.storeUnavailableCaption',
};

function Caption({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text
      style={{
        color: theme.colors.textSecondary,
        fontFamily: theme.fonts.sans,
        fontSize: 12.5,
        lineHeight: 18,
        textAlign: 'center',
      }}
    >
      {children}
    </Text>
  );
}

function QuietLink({
  title,
  onPress,
  disabled = false,
}: {
  title: string;
  onPress(): void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      android_ripple={{ color: theme.colors.pressFeedback, borderless: true }}
      style={({ pressed }) => ({
        minHeight: 40,
        paddingHorizontal: 10,
        justifyContent: 'center',
        alignItems: 'center',
        opacity: disabled ? 0.4 : pressed && Platform.OS !== 'android' ? 0.65 : 1,
      })}
    >
      <Text
        numberOfLines={1}
        style={{
          color: theme.colors.textSecondary,
          fontFamily: theme.fonts.sans,
          fontSize: 13,
          fontWeight: '500',
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}

/**
 * 商业化工业工具级 Pro 付费页（DEWALT / Milwaukee 视觉规范）。
 * 只负责展示：沿用原有购买状态机、动态价格与显式继续任务，不写授权或调用商店。
 */
export default function ProPaywallView(props: ProPaywallViewProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const { height, fontScale } = useWindowDimensions();
  const [faqOpen, setFaqOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const unit = props.unit ?? 'fractional';
  const totalHistoryCount = props.totalHistoryCount ?? 0;
  const hiddenHistoryCount = Math.max(0, totalHistoryCount - 10);
  const calibrationDraft = props.calibrationDraft ?? null;

  const busy = purchaseBusy(props.phase);
  const disabled = busy || Boolean(props.continuing);
  const waiting = props.phase === 'pending' || props.phase === 'purchasing';
  const loading = props.phase === 'loading' || props.phase === 'restoring';
  const passPrice = props.unlocked ? null : props.passPrice ?? null;
  const plan: ProPlan = passPrice ? props.plan ?? 'lifetime' : 'lifetime';
  const firstRunResult = props.firstRunResult ?? null;
  const launchNote = plan === 'lifetime' && props.priceAfterLaunch
    ? t('paywall.launchPrice', { price: props.priceAfterLaunch })
    : null;
  // 横屏、小高度或放大字体时，让操作区随整页滚动，避免固定区域吞掉内容。
  const footerInScroll = height < (passPrice ? 700 : 640) || fontScale > 1.2;
  const showRestore = !props.isWeb && !props.unlocked && !waiting;
  const showTryFree = !props.unlocked && !waiting && !calibrationDraft && Boolean(props.onTryFreeCalibration);

  const storeFailureText = props.failureReason
    ? t(STORE_FAILURE_KEYS[storeFailureKind(props.failureReason, props.billingResponse)])
    : null;
  const buyBlocked = props.error === SKU_UNAVAILABLE_MESSAGE && storeFailureText !== null;
  const errorKey = purchaseMessageKey(props.error);
  const localizedError = buyBlocked ? storeFailureText : errorKey ? t(errorKey) : props.error;
  const statusText = props.phase === 'pending' ? t('paywall.statusPending')
    : props.phase === 'purchasing' ? t('paywall.statusPurchasing')
    : props.phase === 'restoring' ? t('paywall.statusRestoring')
    : props.phase === 'loading' ? t('paywall.statusLoading') : null;

  const headline = paywallHeadline({
    intent: props.intent,
    scene: props.scene,
    hasCalibrationDraft: calibrationDraft !== null,
    hiddenHistoryCount,
    hasFirstRunResult: firstRunResult !== null,
  });

  const heroTitleText =
    headline === 'first_run'
      ? t('paywall.firstRun.title')
      : headline === 'own_bender'
      ? t('paywall.ownBender.title')
      : headline === 'calibration_draft' && calibrationDraft
        ? t('paywall.personalCalibrationTitle', {
            delta: formatSignedDelta(calibrationDraft.deltaInches, unit),
          })
        : headline === 'hidden_history'
          ? t('paywall.historyHiddenTitle', {
              total: totalHistoryCount,
              hidden: hiddenHistoryCount,
            })
          : t('paywall.heroTitle');

  const unlockedTitle =
    props.phase === 'restored'
      ? t('paywall.unlockedRestoredTitle')
      : t('paywall.unlockedReadyTitle');

  const unlockedContinueTitle = props.returnsOnly
    ? t('keypad.done')
    : props.intent.kind === 'calibration' && calibrationDraft
      ? t('paywall.continue.saveAndApplyDraft', { name: calibrationDraft.profileName })
      : t(CONTINUE_KEYS[props.intent.kind]);

  const isDark = theme.scheme === 'dark';
  const heroBg = '#0F151D';
  const cardBg = isDark ? '#151E28' : theme.colors.card;
  const proColumnBg = isDark ? 'rgba(244, 195, 23, 0.08)' : 'rgba(244, 195, 23, 0.14)';
  const proTextColor = isDark ? '#F4C317' : '#0F2B46';
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.colors.border;

  const contextBannerText =
    !props.unlocked && calibrationDraft && headline !== 'calibration_draft'
      ? t('paywall.contextDraft', {
          name: calibrationDraft.profileName,
          delta: formatSignedDelta(calibrationDraft.deltaInches, unit),
        })
      : !props.unlocked && hiddenHistoryCount > 0 && headline !== 'hidden_history'
        ? t('paywall.historyHiddenTitle', {
            total: totalHistoryCount,
            hidden: hiddenHistoryCount,
          })
        : null;

  // 底部次级文本操作列表：按状态显示，弱化视觉权重
  const secondaryActions: Array<{ key: string; title: string; onPress(): void; disabled?: boolean }> = [];
  if (props.unlocked && props.returnsOnly) {
    // 主按钮就是回到原来的页面，不再重复一个。
  } else if (props.unlocked || waiting) {
    secondaryActions.push({
      key: 'close',
      title: props.unlocked ? t('paywall.backToCalculators') : t('paywall.continueWithFree'),
      onPress: props.onClose,
      disabled: Boolean(props.continuing),
    });
  } else {
    if (showTryFree && props.onTryFreeCalibration) {
      secondaryActions.push({
        key: 'try-free',
        title: t('paywall.actionTryFree'),
        onPress: props.onTryFreeCalibration,
        disabled,
      });
    }
    if (showRestore) {
      secondaryActions.push({
        key: 'restore',
        title: t('paywall.actionRestore'),
        onPress: props.onRestore,
        disabled,
      });
    }
    secondaryActions.push({
      key: 'faq',
      title: t('paywall.actionFaq'),
      onPress: () => setFaqOpen(true),
    });
  }

  const footer = (
    <View
      style={[
        styles.dock,
        {
          borderTopColor: theme.colors.border,
          backgroundColor: theme.colors.card,
          paddingBottom: Math.max(props.bottomInset ?? 0, 12),
        },
      ]}
    >
      {statusText && !props.unlocked ? (
        <View
          accessibilityLiveRegion="polite"
          style={{ flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}
        >
          {props.phase !== 'pending' ? <ActivityIndicator color={theme.colors.accentText} /> : null}
          <Caption>{statusText}</Caption>
        </View>
      ) : null}

      {props.error ? (
        <Text
          accessibilityLiveRegion="polite"
          style={{
            color: props.phase === 'cancelled' ? theme.colors.textSecondary : theme.colors.error,
            fontSize: 13,
            lineHeight: 18,
            textAlign: 'center',
          }}
        >
          {localizedError}
        </Text>
      ) : null}

      {props.unlocked ? (
        <BigButton
          title={props.continuing ? t('paywall.openingTask') : unlockedContinueTitle}
          onPress={props.onContinue}
          disabled={Boolean(props.continuing)}
          variant="accent"
          style={styles.ctaButton}
        />
      ) : props.isWeb ? (
        <>
          <Caption>{t('paywall.webCaption')}</Caption>
          <BigButton
            title={t('paywall.getAndroidApp')}
            variant="accent"
            onPress={props.onBuy}
            style={styles.ctaButton}
          />
        </>
      ) : waiting ? (
        <BigButton
          title={props.checking ? t('paywall.checkingPurchase') : t('paywall.checkPurchaseStatus')}
          variant="secondary"
          disabled={props.checking}
          onPress={props.onRetry}
          style={styles.ctaButton}
        />
      ) : loading ? (
        <BigButton
          title={props.phase === 'restoring' ? t('paywall.restoringPurchase') : t('paywall.loadingPrice')}
          variant="accent"
          disabled
          onPress={props.onBuy}
          style={styles.ctaButton}
        />
      ) : props.price ? (
        <>
          {passPrice ? (
            <PaywallPlanPicker
              selected={plan}
              lifetimePrice={props.price}
              passPrice={passPrice}
              comparison={props.planComparison ?? null}
              disabled={disabled}
              onSelect={(next) => props.onPlanSelect?.(next)}
            />
          ) : null}
          <BigButton
            title={
              passPrice
                ? plan === 'pass'
                  ? t('paywall.plan.buyPass', { price: passPrice })
                  : t('paywall.plan.buyLifetime', { price: props.price })
                : t('paywall.unlockWithPrice', { price: props.price })
            }
            variant="accent"
            onPress={props.onBuy}
            disabled={disabled}
            style={styles.ctaButton}
          />
          <Text
            style={[
              styles.dockSubtitle,
              { color: theme.colors.textSecondary, fontFamily: theme.fonts.sans },
              launchNote ? { color: theme.colors.textPrimary, fontWeight: '700' } : null,
            ]}
          >
            {plan === 'pass'
              ? t('paywall.plan.passTerms')
              : launchNote
                ?? (passPrice && props.planComparison?.yearlySavingsPercent
                  ? t('paywall.plan.lifetimeSavings', { percent: props.planComparison.yearlySavingsPercent })
                  : t('paywall.oneTimeLifetime'))}
          </Text>
          {props.priceFromCache ? <Caption>{t('paywall.cachedPriceNote')}</Caption> : null}
          {props.priceFromCache && storeFailureText && !buyBlocked ? (
            <Caption>{storeFailureText}</Caption>
          ) : null}
          {props.priceFromCache && storeFailureText ? (
            <BigButton
              title={props.checking ? t('paywall.loadingPrice') : t('paywall.retryStore')}
              variant="secondary"
              onPress={props.onRetry}
              disabled={disabled || props.checking}
            />
          ) : null}
        </>
      ) : (
        <>
          {buyBlocked ? null : (
            <Caption>{storeFailureText ?? t('paywall.storeUnavailableCaption')}</Caption>
          )}
          <BigButton
            title={props.checking ? t('paywall.loadingPrice') : t('paywall.retryStore')}
            variant="secondary"
            onPress={props.onRetry}
            disabled={disabled || props.checking}
            style={styles.ctaButton}
          />
        </>
      )}

      {firstRunResult && !props.unlocked && !waiting ? (
        <Pressable
          accessibilityRole="button"
          onPress={props.onClose}
          android_ripple={{ color: theme.colors.pressFeedback }}
          style={styles.keepFree}
        >
          <Text style={{ color: theme.colors.textPrimary, fontFamily: theme.fonts.sans, fontSize: 15, fontWeight: '600' }}>
            {t('paywall.keepUsingFree')}
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.secondaryRow}>
        {secondaryActions.map((action, index) => (
          <View key={action.key} style={styles.secondaryItem}>
            {index > 0 ? (
              <Text style={[styles.secondaryDot, { color: theme.colors.border }]}>·</Text>
            ) : null}
            <QuietLink
              title={action.title}
              onPress={action.onPress}
              disabled={action.disabled}
            />
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        {!props.unlocked ? (
          /* 1. 无边框通栏沉浸式电工头图（铺满顶部，右上角 × 明确关闭整个付费弹窗） */
          <View
            style={[
              styles.heroFullBleed,
              {
                height: firstRunResult
                  ? undefined
                  : (passPrice ? 196 : 248) + (Platform.OS === 'web' ? 0 : (props.topInset ?? 0)),
                backgroundColor: heroBg,
                borderBottomWidth: isDark ? 0 : StyleSheet.hairlineWidth,
                borderBottomColor: theme.colors.border,
              },
            ]}
          >
            {firstRunResult ? (
              <PaywallResultHero entry={firstRunResult} topInset={props.topInset ?? 0} />
            ) : (
              <Image
                source={{ uri: PAYWALL_HERO_DATA_URI }}
                resizeMode="cover"
                fadeDuration={0}
                accessibilityIgnoresInvertColors
                accessible={false}
                style={styles.heroImage}
              />
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('paywall.closeA11y')}
              onPress={props.onClose}
              hitSlop={10}
              style={({ pressed }) => [
                styles.heroCloseBtn,
                styles.closeCircle,
                {
                  top: Platform.OS === 'web' ? 12 : Math.max(props.topInset ?? 0, 12),
                  right: 16,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <CloseIcon size={18} color="#F4F7FA" />
            </Pressable>
          </View>
        ) : null}

        <View
          style={[
            styles.content,
            {
              paddingTop: props.unlocked
                ? Platform.OS === 'web'
                  ? 12
                  : Math.max(props.topInset ?? 0, 12)
                : 14,
            },
            props.unlocked && !footerInScroll ? { flexGrow: 1, justifyContent: 'center' } : null,
          ]}
        >
          {props.unlocked ? (
            <View style={{ gap: 16 }}>
              <View style={styles.unlockedCloseRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('paywall.closeA11y')}
                  onPress={props.onClose}
                  hitSlop={10}
                  style={({ pressed }) => [
                    styles.closeCircle,
                    { opacity: pressed ? 0.75 : 1 },
                  ]}
                >
                  <CloseIcon size={18} color="#F4F7FA" />
                </Pressable>
              </View>
              <View style={{ gap: 6 }}>
                <Text
                  accessibilityRole="header"
                  style={{
                    color: theme.colors.textPrimary,
                    fontFamily: theme.fonts.sans,
                    fontSize: 24,
                    lineHeight: 30,
                    fontWeight: '700',
                    letterSpacing: -0.3,
                  }}
                >
                  {unlockedTitle}
                </Text>
                <Text style={{ color: theme.colors.textSecondary, fontFamily: theme.fonts.sans, fontSize: 14, lineHeight: 20 }}>
                  {props.onPass ? t('paywall.unlockedPassSubtitle') : t('paywall.unlockedSubtitle')}
                </Text>
              </View>
              <View
                style={{
                  gap: 8,
                  paddingVertical: 16,
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderColor: theme.colors.border,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <CheckIcon size={20} color={theme.colors.success} />
                  <Text
                    style={{
                      color: theme.colors.textPrimary,
                      fontFamily: theme.fonts.sans,
                      fontSize: 15,
                      fontWeight: '600',
                    }}
                  >
                    {t('paywall.readyOnDevice')}
                  </Text>
                </View>
                <Text style={{ color: theme.colors.textSecondary, fontFamily: theme.fonts.sans, fontSize: 13.5, lineHeight: 20 }}>
                  {props.returnsOnly
                    ? t('paywall.readyDefaultNote')
                    : props.intent.kind === 'calibration' && calibrationDraft
                    ? t('paywall.readyDraftNote', { name: calibrationDraft.profileName })
                    : props.intent.kind === 'calibration' || props.intent.kind === 'bender'
                      ? t('paywall.readyCalibrationNote')
                      : t('paywall.readyDefaultNote')}
                </Text>
              </View>
            </View>
          ) : (
            <>
              {/* 主副标题（独立置于通栏头图下方，零重叠） */}
              <View style={styles.heroTextBlock}>
                <Text
                  accessibilityRole="header"
                  numberOfLines={2}
                  adjustsFontSizeToFit
                  minimumFontScale={0.88}
                  style={[
                    styles.heroHeadline,
                    { color: theme.colors.textPrimary, fontFamily: theme.fonts.sans },
                  ]}
                >
                  {heroTitleText}
                </Text>
                {headline === 'own_bender' || headline === 'first_run' ? (
                  <Text
                    style={[
                      styles.heroSubtitle,
                      { color: theme.colors.textSecondary, fontFamily: theme.fonts.sans },
                    ]}
                  >
                    {t(headline === 'first_run' ? 'paywall.firstRun.subtitle' : 'paywall.ownBender.subtitle')}
                  </Text>
                ) : (
                  <Text
                    style={[
                      styles.heroSubtitle,
                      { color: theme.colors.textSecondary, fontFamily: theme.fonts.sans },
                    ]}
                  >
                    {t('paywall.heroSubBefore')}
                    <Text
                      style={[
                        styles.heroHighlight,
                        { color: theme.colors.accentText, fontFamily: theme.fonts.sans },
                      ]}
                    >
                      {t('paywall.heroSubHighlight')}
                    </Text>
                    {t('paywall.heroSubAfter')}
                  </Text>
                )}
              </View>

              {/* 上下文提示条（仅当用户带有实测草稿或隐藏历史时出现） */}
              {contextBannerText ? (
                <View
                  style={[
                    styles.contextBanner,
                    {
                      backgroundColor: proColumnBg,
                      borderColor: isDark ? 'rgba(244, 195, 23, 0.35)' : theme.colors.accent,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: proTextColor,
                      fontFamily: theme.fonts.sans,
                      fontSize: 12.5,
                      lineHeight: 17,
                      fontWeight: '600',
                    }}
                  >
                    {contextBannerText}
                  </Text>
                </View>
              ) : null}

              {/* 2. 精简 Free / Pro 权益对比卡片 */}
              <View
                style={[
                  styles.matrixCard,
                  {
                    backgroundColor: cardBg,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.matrixHeaderRow,
                    { borderBottomColor: dividerColor },
                  ]}
                >
                  <View style={styles.colFeature}>
                    <Text
                      style={[
                        styles.headerText,
                        { color: theme.colors.textSecondary, fontFamily: theme.fonts.mono },
                      ]}
                    >
                      {t('paywall.matrix.feature')}
                    </Text>
                  </View>
                  <View style={styles.colFree}>
                    <Text
                      style={[
                        styles.headerText,
                        styles.centerText,
                        { color: theme.colors.textSecondary, fontFamily: theme.fonts.mono },
                      ]}
                    >
                      {t('paywall.matrix.free')}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.colPro,
                      styles.colProHeader,
                      {
                        backgroundColor: proColumnBg,
                        borderTopColor: theme.colors.accent,
                        borderLeftColor: isDark
                          ? 'rgba(244, 195, 23, 0.22)'
                          : 'rgba(15, 43, 70, 0.14)',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.headerTextPro,
                        styles.centerText,
                        { color: proTextColor, fontFamily: theme.fonts.mono },
                      ]}
                    >
                      {t('paywall.matrix.pro')}
                    </Text>
                  </View>
                </View>

                {MATRIX_ROWS.map(([labelKey, freeKey, proKey], index) => {
                  const isLast = index === MATRIX_ROWS.length - 1;
                  const isNumericRow = index === MATRIX_ROWS.length - 1;
                  return (
                    <View
                      key={labelKey}
                      style={[
                        styles.matrixRow,
                        !isLast && {
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: dividerColor,
                        },
                      ]}
                    >
                      <View style={styles.colFeature}>
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                          style={[
                            styles.featureText,
                            { color: theme.colors.textPrimary, fontFamily: theme.fonts.sans },
                          ]}
                        >
                          {t(labelKey)}
                        </Text>
                      </View>
                      <View style={styles.colFree}>
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                          style={[
                            styles.freeText,
                            styles.centerText,
                            {
                              color: theme.colors.textSecondary,
                              fontFamily: isNumericRow ? theme.fonts.mono : theme.fonts.sans,
                            },
                          ]}
                        >
                          {t(freeKey)}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.colPro,
                          {
                            backgroundColor: proColumnBg,
                            borderLeftColor: isDark
                              ? 'rgba(244, 195, 23, 0.22)'
                              : 'rgba(15, 43, 70, 0.14)',
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                          style={[
                            styles.proText,
                            styles.centerText,
                            {
                              color: proTextColor,
                              fontFamily: isNumericRow ? theme.fonts.mono : theme.fonts.sans,
                            },
                          ]}
                        >
                          {t(proKey)}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>

              {/* 3. 轻量信任信息条（Lucide 线性图标，横向紧凑排列） */}
              <View style={styles.trustRow}>
                <View style={styles.trustItem}>
                  <BanIcon size={14} color={theme.colors.textSecondary} />
                  <Text
                    style={[
                      styles.trustText,
                      { color: theme.colors.textSecondary, fontFamily: theme.fonts.sans },
                    ]}
                  >
                    {t('paywall.trust.adFree')}
                  </Text>
                </View>
                <View style={styles.trustItem}>
                  <WifiOffIcon size={14} color={theme.colors.textSecondary} />
                  <Text
                    style={[
                      styles.trustText,
                      { color: theme.colors.textSecondary, fontFamily: theme.fonts.sans },
                    ]}
                  >
                    {t('paywall.trust.worksOffline')}
                  </Text>
                </View>
                <View style={styles.trustItem}>
                  <RefreshCwIcon size={14} color={theme.colors.textSecondary} />
                  <Text
                    style={[
                      styles.trustText,
                      { color: theme.colors.textSecondary, fontFamily: theme.fonts.sans },
                    ]}
                  >
                    {t('paywall.trust.futureUpdates')}
                  </Text>
                </View>
              </View>
            </>
          )}
        </View>
        {footerInScroll ? <View style={styles.footerWrap}>{footer}</View> : null}
      </ScrollView>
      {!footerInScroll ? <View style={styles.footerWrap}>{footer}</View> : null}

      {/* FAQ 抽屉（避免拉长主屏，保持首屏紧凑商业感） */}
      <BottomSheetShell
        visible={faqOpen}
        title={t('paywall.faqHeading')}
        closeLabel={t('workbench.closeDiagram')}
        onClose={() => setFaqOpen(false)}
      >
        <ScrollView style={{ maxHeight: Math.min(height * 0.6, 420) }}>
          {(passPrice ? PLAN_FAQ_KEYS : FAQ_KEYS).map(([questionKey, answerKey], index) => {
            const isOpen = openFaqIndex === index;
            return (
              <View key={questionKey}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isOpen }}
                  onPress={() => setOpenFaqIndex(isOpen ? null : index)}
                  android_ripple={{ color: theme.colors.pressFeedback }}
                  style={[
                    styles.faqRow,
                    { borderBottomColor: theme.colors.border },
                  ]}
                >
                  <Text
                    style={{
                      flex: 1,
                      color: theme.colors.textPrimary,
                      fontSize: 14,
                      lineHeight: 20,
                      fontWeight: '600',
                    }}
                  >
                    {t(questionKey)}
                  </Text>
                  <View
                    style={[
                      styles.faqChevron,
                      isOpen ? null : { transform: [{ rotate: '-90deg' }] },
                    ]}
                  >
                    <ChevronDownIcon size={16} color={theme.colors.accentText} />
                  </View>
                </Pressable>
                {isOpen ? (
                  <View style={styles.faqAnswer}>
                    <Text
                      style={{
                        color: theme.colors.textSecondary,
                        fontSize: 13.5,
                        lineHeight: 20,
                      }}
                    >
                      {t(answerKey)}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      </BottomSheetShell>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
  },
  content: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 12,
  },
  footerWrap: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  heroFullBleed: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroCloseBtn: {
    position: 'absolute',
  },
  unlockedCloseRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  closeCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(15, 21, 29, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTextBlock: {
    gap: 4,
    paddingHorizontal: 2,
  },
  heroHeadline: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '800',
    letterSpacing: -0.35,
  },
  heroSubtitle: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '400',
  },
  heroHighlight: {
    fontWeight: '700',
  },
  contextBanner: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  matrixCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  matrixHeaderRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 36,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  matrixRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 43,
  },
  colFeature: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 8,
  },
  colFree: {
    width: 82,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  colPro: {
    width: 100,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  colProHeader: {
    borderTopWidth: 2,
  },
  headerText: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  headerTextPro: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  featureText: {
    fontSize: 14,
    fontWeight: '600',
  },
  freeText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  proText: {
    fontSize: 13,
    fontWeight: '700',
  },
  centerText: {
    textAlign: 'center',
  },
  trustRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    columnGap: 12,
    rowGap: 6,
    paddingHorizontal: 4,
    paddingTop: 0,
  },
  trustItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  trustText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  dock: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  ctaButton: {
    minHeight: 52,
    borderRadius: 12,
  },
  dockSubtitle: {
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '500',
    textAlign: 'center',
  },
  keepFree: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
  secondaryItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  secondaryDot: {
    fontSize: 14,
    marginHorizontal: 2,
  },
  faqRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
  },
  faqChevron: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  faqAnswer: {
    paddingVertical: 10,
  },
});
