import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { displaySpecName, isHookDatum } from '../calculators/geometry/benderSpecs';
import BenderQuickSheet from '../components/benderQuickSheet';
import BendTabOrderSheet, { BEND_TAB_META } from '../components/bendTabOrderSheet';
import BigButton from '../components/bigButton';
import Card from '../components/card';
import FeedbackCard from '../components/feedbackCard';
import LanguageSwitcher from '../components/languageSwitcher';
import RatingCard from '../components/ratingCard';
import SectionHeader from '../components/sectionHeader';
import SegmentedControl from '../components/segmentedControl';
import StatusBadge from '../components/statusBadge';
import { ChevronRightIcon } from '../components/toolIcons';
import TradeToolsCard from '../components/tradeToolsCard';
import { useI18n } from '../i18n';
import { trackEvent } from '../lib/analytics';
import { benderListPaywallParams, consumeBenderListReopen } from '../lib/benderListEntry';
import { useBenderProfiles } from '../lib/benderProfileStore';
import { useBenderSpec } from '../lib/benderSpecStore';
import { useBendTabOrder } from '../lib/bendTabOrderStore';
import { logFirebaseUnitSystemChanged } from '../lib/firebase';
import { trackGrowthEvent } from '../lib/growth';
import { loadPendingProTask } from '../lib/pendingProIntent';
import { formatSignedDelta } from '../lib/pendingCalibrationDraftStore';
import type { PendingProTask } from '../lib/pendingProTaskStore';
import { passDaysLeft } from '../lib/proPass';
import { useProAccess } from '../lib/proStore';
import { formatLength, type UnitSystem } from '../lib/units';
import { useUnitSystem } from '../lib/unitStore';
import { openPassPaywall, openPaywallFromTab } from '../navigation/openPaywall';
import type { RootTabParamList } from '../navigation/rootTabs';
import { isWideDesktopViewport, workspaceMaxWidth } from '../seo/calculatorNav';
import { useTheme } from '../theme';

const UNIT_OPTIONS: ReadonlyArray<{
  key: UnitSystem;
  labelKey: 'common.unit.fractional' | 'common.unit.decimal' | 'common.unit.metric';
}> = [
  { key: 'fractional', labelKey: 'common.unit.fractional' },
  { key: 'decimal', labelKey: 'common.unit.decimal' },
  { key: 'metric', labelKey: 'common.unit.metric' },
];

/**
 * 独立低频设置页（T3 收拢）：
 * 统一承载 Units、Language、My Bender & Calibration、Pro 状态、评分、工单反馈与 Trade Tools，
 * 让高频弯管工作台保持 100% 干净零干扰。
 */
export default function SettingsScreen() {
  const theme = useTheme();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const { unit, setUnit } = useUnitSystem();
  const { spec } = useBenderSpec();
  const { activeProfile } = useBenderProfiles();
  const { access, phase, pendingPurchase, plan, passExpiresAt } = useProAccess();
  const { state: tabOrderState } = useBendTabOrder();
  const navigation = useNavigation<NavigationProp<RootTabParamList>>();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [orderSheetOpen, setOrderSheetOpen] = useState(false);
  const [pendingTask, setPendingTask] = useState<PendingProTask | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadPendingProTask().then((task) => {
        if (active) setPendingTask(task);
      });
      return () => {
        active = false;
      };
    }, [access, phase]),
  );

  // 从列表去了付费页又没买就返回：重新打开列表。
  useFocusEffect(
    useCallback(() => {
      if (consumeBenderListReopen('settings')) setSheetOpen(true);
    }, []),
  );

  const tabOrderPreview = tabOrderState.order
    .slice(0, 3)
    .map((route) => t(BEND_TAB_META[route].labelKey))
    .join(' · ');

  const isWideWeb = Platform.OS === 'web' && isWideDesktopViewport(width);
  const maxWidth = isWideWeb ? workspaceMaxWidth(width) : 720;
  const onPass = plan === 'pass';
  const passDays = passExpiresAt === null ? 0 : Math.max(1, passDaysLeft(passExpiresAt, Date.now()));

  const handleUnitChange = (next: UnitSystem) => {
    if (next !== unit) {
      trackEvent('unit_changed', { unit: next });
      logFirebaseUnitSystemChanged(unit, next);
    }
    setUnit(next);
  };

  const openCalcScreen = (
    screen: 'GuidedCalibration' | 'Bender',
    params?: Record<string, unknown>,
  ) => {
    navigation.navigate('CalcHome', { screen, params } as never);
  };

  const datumText = isHookDatum(spec)
    ? t('benderSheet.datumHook')
    : t('benderSheet.datumArrow');

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.background }}
      contentContainerStyle={[
        styles.content,
        { maxWidth, padding: isWideWeb ? 24 : 16, gap: 12 },
      ]}
    >
      {/* Pro 状态置顶（未解锁：高辨识度金边卡；已解锁：单行精简卡；待确认/待继续任务合并于此） */}
      {pendingPurchase || phase === 'purchasing' || (access === 'unlocked' && pendingTask) ? (
        <Card
          style={{
            gap: 8,
            borderRadius: theme.radii.card,
            backgroundColor: theme.colors.resultBackground,
            borderColor:
              theme.scheme === 'dark' ? 'rgba(244, 195, 23, 0.45)' : theme.colors.accent,
          }}
        >
          <View style={styles.rowBetween}>
            <Text style={[styles.label, { color: theme.colors.resultText, flex: 1 }]}>
              {access === 'unlocked' ? t('home.proReadyTitle') : t('home.proPendingTitle')}
            </Text>
            <StatusBadge label="PRO" tone="pro" />
          </View>
          <Text style={{ color: theme.colors.resultLabel, fontSize: 13, lineHeight: 18 }}>
            {access === 'unlocked' ? t('home.proReadyBody') : t('home.proPendingBody')}
          </Text>
          <BigButton
            title={
              access === 'unlocked'
                ? t('home.proContinueButton')
                : t('home.proCheckStatusButton')
            }
            variant="accent"
            style={{ minHeight: 44 }}
            onPress={() =>
              openPaywallFromTab(navigation, {
                triggerSource: 'pending_resume',
                intent: pendingTask?.intent ?? { kind: 'calibration' },
                pendingTaskId: pendingTask?.id,
              })
            }
          />
        </Card>
      ) : access !== 'unlocked' ? (
        <Card
          style={{
            gap: 10,
            padding: 14,
            borderRadius: theme.radii.card,
            backgroundColor: theme.colors.resultBackground,
            borderColor:
              theme.scheme === 'dark' ? 'rgba(244, 195, 23, 0.45)' : theme.colors.accent,
          }}
        >
          <View style={styles.rowBetween}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              style={{
                color: theme.colors.resultText,
                fontFamily: theme.fonts.sans,
                fontSize: 16,
                fontWeight: '700',
                flex: 1,
                minWidth: 0,
              }}
            >
              {t('settings.sectionPro')}
            </Text>
            <StatusBadge label={t('settings.proTopBadge')} tone="pro" />
          </View>
          <Text style={{ color: theme.colors.resultLabel, fontSize: 13, lineHeight: 18 }}>
            {t('settings.proTopPitch')}
          </Text>
          <BigButton
            title={t('paywall.viewPlans')}
            variant="accent"
            rightIcon={<ChevronRightIcon size={16} color={theme.colors.onControlAccent} />}
            style={{ minHeight: 44 }}
            onPress={() =>
              openPaywallFromTab(navigation, {
                triggerSource: 'settings_screen',
                intent: { kind: 'calibration' },
              })
            }
          />
        </Card>
      ) : (
        <Card
          style={{
            gap: 4,
            paddingVertical: 11,
            paddingHorizontal: 14,
            borderRadius: theme.radii.card,
          }}
        >
          <View style={styles.rowBetween}>
            <Text style={[styles.label, { color: theme.colors.textPrimary, flex: 1 }]}>
              {onPass ? t('settings.proPassTitle') : t('settings.proUnlockedTitle')}
            </Text>
            <StatusBadge label="PRO" tone="success" />
          </View>
          <Text
            numberOfLines={2}
            style={{ color: theme.colors.textSecondary, fontSize: 12.5, lineHeight: 17 }}
          >
            {onPass
              ? passDays === 1
                ? t('settings.proPassBodyLastDay')
                : t('settings.proPassBody', { days: passDays })
              : t('settings.proUnlockedBody')}
          </Text>
          {onPass ? (
            <BigButton
              title={t('settings.proPassUpgrade')}
              variant="secondary"
              style={{ minHeight: 44, marginTop: 6 }}
              onPress={() => openPassPaywall(navigation, 'pass_upgrade')}
            />
          ) : null}
        </Card>
      )}

      {/* 偏好：单位 & 语言 */}
      <SectionHeader title={t('settings.sectionPreferences')} />
      <Card style={{ gap: 10, padding: 13, borderRadius: theme.radii.card }}>
        <View style={styles.rowBetween}>
          <Text style={[styles.label, { color: theme.colors.textPrimary, flexShrink: 0 }]}>
            {t('common.units')}
          </Text>
          <SegmentedControl
            inline
            value={unit}
            options={UNIT_OPTIONS.map((opt) => ({
              value: opt.key,
              label: t(opt.labelKey),
            }))}
            onChange={handleUnitChange}
          />
        </View>

        <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />

        <View style={styles.rowBetween}>
          <Text style={[styles.label, { color: theme.colors.textPrimary }]}>
            {t('settings.languageLabel')}
          </Text>
          <LanguageSwitcher tone="surface" />
        </View>

        <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />

        <Pressable
          accessibilityRole="button"
          onPress={() => setOrderSheetOpen(true)}
          style={({ pressed }) => [
            styles.rowBetween,
            { paddingVertical: 4, opacity: pressed ? 0.75 : 1 },
          ]}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.label, { color: theme.colors.textPrimary }]}>
              {t('settings.tabOrderLabel')}
            </Text>
            <Text
              numberOfLines={1}
              style={{
                color: theme.colors.textSecondary,
                fontSize: 12.5,
                marginTop: 2,
              }}
            >
              {tabOrderPreview}…
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text
              style={{
                color: theme.colors.accentText,
                fontSize: 13,
                fontWeight: '700',
              }}
            >
              {t('settings.tabOrderAction')}
            </Text>
            <ChevronRightIcon size={16} color={theme.colors.textSecondary} />
          </View>
        </Pressable>
      </Card>

      {/* 我的弯管器与校准 */}
      <SectionHeader title={t('settings.sectionBender')} />
      <Card style={{ gap: 10, borderRadius: theme.radii.card }}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text
                numberOfLines={1}
                style={{
                  color: theme.colors.textPrimary,
                  fontSize: 16,
                  fontWeight: '700',
                  flex: 1,
                  minWidth: 0,
                }}
              >
                {activeProfile.source !== 'standard'
                  ? activeProfile.name
                  : displaySpecName(spec)}
              </Text>
              <StatusBadge
                label={
                  activeProfile.source === 'calibrated'
                    ? t('benderSheet.calibratedBadge')
                    : t('benderSheet.factoryPresetBadge')
                }
                tone={activeProfile.source === 'calibrated' ? 'success' : 'neutral'}
              />
            </View>
            <Text
              style={{
                color: theme.colors.textSecondary,
                fontFamily: theme.fonts.mono,
                fontSize: 12.5,
                marginTop: 2,
                fontVariant: ['tabular-nums'],
              }}
            >
              {t('benderSheet.specLine', {
                takeUp: formatLength(spec.takeUp, unit),
                radius: formatLength(spec.centerlineRadius, unit),
                datum: datumText,
              })}
            </Text>
            {activeProfile.source !== 'standard' &&
            (Math.abs(activeProfile.calibrationOffset) > 1e-6 ||
              (activeProfile.actualDeduct !== null &&
                Math.abs(activeProfile.actualDeduct - (activeProfile.nominalDeduct ?? activeProfile.takeUp)) > 1e-6)) ? (
              <Text
                style={{
                  color: theme.colors.accentText,
                  fontFamily: theme.fonts.mono,
                  fontSize: 12,
                  fontWeight: '600',
                  marginTop: 2,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {t('benderSheet.offsetNote', {
                  nominal: formatLength(activeProfile.nominalDeduct ?? activeProfile.takeUp, unit),
                  offset: formatSignedDelta(
                    Math.abs(activeProfile.calibrationOffset) > 1e-6
                      ? activeProfile.calibrationOffset
                      : (activeProfile.actualDeduct ?? activeProfile.takeUp) -
                          (activeProfile.nominalDeduct ?? activeProfile.takeUp),
                    unit,
                  ),
                })}
              </Text>
            ) : null}
          </View>
        </View>
        <View style={styles.buttonPair}>
          <BigButton
            title={t('settings.changeBender')}
            variant="secondary"
            dense
            onPress={() => {
              trackGrowthEvent('bender_sheet_opened', { source: 'settings' });
              setSheetOpen(true);
            }}
            style={{ flex: 1, paddingHorizontal: 10, minHeight: 42 }}
          />
          <BigButton
            title={t('home.tool.guidedCalibration.name')}
            variant="accent"
            dense
            onPress={() => {
              trackEvent('calibration_cta_click', { source: 'settings_screen' });
              openCalcScreen('GuidedCalibration', { entrySource: 'settings_screen' });
            }}
            style={{ flex: 1, paddingHorizontal: 10, minHeight: 42 }}
          />
        </View>
      </Card>

      {/* 评分 / 反馈 / 更多工具 */}
      <SectionHeader title={t('settings.sectionSupport')} />
      {Platform.OS !== 'web' ? <RatingCard source="settings" /> : null}
      <FeedbackCard />
      <TradeToolsCard source="settings" />

      <BenderQuickSheet
        visible={sheetOpen}
        source="settings_sheet"
        onClose={() => setSheetOpen(false)}
        onOpenDialIn={() =>
          openCalcScreen('GuidedCalibration', { entrySource: 'settings_sheet' })
        }
        onOpenCustom={() =>
          openCalcScreen('Bender', { createCustom: true })
        }
        onUnlockCustom={(entryPoint) =>
          openPaywallFromTab(navigation, benderListPaywallParams(entryPoint, 'settings'))
        }
        onUnlockSaved={() => openPassPaywall(navigation, 'pass_expired')}
      />

      <BendTabOrderSheet
        visible={orderSheetOpen}
        source="settings"
        onClose={() => setOrderSheetOpen(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 32,
  },
  groupTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  label: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  segmentTrack: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 9,
    padding: 3,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    minHeight: 40,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  buttonPair: {
    flexDirection: 'row',
    gap: 8,
  },
});
