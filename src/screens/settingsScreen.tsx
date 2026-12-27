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
import { useProAccess } from '../lib/proStore';
import { formatLength, type UnitSystem } from '../lib/units';
import { useUnitSystem } from '../lib/unitStore';
import { openPaywallFromTab } from '../navigation/openPaywall';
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
  const { access, phase, pendingPurchase } = useProAccess();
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
        { maxWidth, padding: isWideWeb ? 24 : 16, gap: 14 },
      ]}
    >
      {/* 偏好：单位 & 语言 */}
      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.sectionPreferences')}
      </Text>
      <Card style={{ gap: 12 }}>
        <View style={{ gap: 6 }}>
          <Text style={[styles.label, { color: theme.colors.textPrimary }]}>
            {t('common.units')}
          </Text>
          <View
            style={[
              styles.segmentTrack,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
              },
            ]}
          >
            {UNIT_OPTIONS.map((opt) => {
              const selected = unit === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => handleUnitChange(opt.key)}
                  style={[
                    styles.segmentItem,
                    selected
                      ? {
                          backgroundColor: theme.colors.controlAccent,
                          borderColor: theme.colors.controlAccent,
                        }
                      : null,
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      color: selected
                        ? theme.colors.onControlAccent
                        : theme.colors.textPrimary,
                      fontSize: 13,
                      fontWeight: selected ? '700' : '600',
                    }}
                  >
                    {t(opt.labelKey)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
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

      {/* 待确认购买或待继续 Pro 任务提示（原生端直达工作台后由 Settings 承载） */}
      {pendingPurchase || phase === 'purchasing' || (access === 'unlocked' && pendingTask) ? (
        <Card style={{ gap: 8 }}>
          <Text style={[styles.label, { color: theme.colors.textPrimary }]}>
            {access === 'unlocked' ? t('home.proReadyTitle') : t('home.proPendingTitle')}
          </Text>
          <Text style={{ color: theme.colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
            {access === 'unlocked' ? t('home.proReadyBody') : t('home.proPendingBody')}
          </Text>
          <BigButton
            title={
              access === 'unlocked'
                ? t('home.proContinueButton')
                : t('home.proCheckStatusButton')
            }
            variant="secondary"
            onPress={() =>
              openPaywallFromTab(navigation, {
                triggerSource: 'pending_resume',
                intent: pendingTask?.intent ?? { kind: 'calibration' },
                pendingTaskId: pendingTask?.id,
              })
            }
          />
        </Card>
      ) : null}

      {/* 我的弯管器与校准 */}
      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.sectionBender')}
      </Text>
      <Card style={{ gap: 10 }}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>
              {t('settings.activeBenderLabel')}
            </Text>
            <Text
              numberOfLines={1}
              style={{
                color: theme.colors.textPrimary,
                fontSize: 16,
                fontWeight: '700',
                marginTop: 2,
              }}
            >
              {activeProfile.source !== 'standard'
                ? activeProfile.name
                : displaySpecName(spec)}
            </Text>
            <Text
              style={{
                color: theme.colors.textSecondary,
                fontSize: 13,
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
            onPress={() => {
              trackGrowthEvent('bender_sheet_opened', { source: 'settings' });
              setSheetOpen(true);
            }}
            style={{ flex: 1 }}
          />
          <BigButton
            title={t('home.tool.guidedCalibration.name')}
            variant="primary"
            onPress={() => {
              trackEvent('calibration_cta_click', { source: 'settings_screen' });
              openCalcScreen('GuidedCalibration', { entrySource: 'settings_screen' });
            }}
            style={{ flex: 1 }}
          />
        </View>
      </Card>

      {/* Pro 状态 */}
      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.sectionPro')}
      </Text>
      <Card style={{ gap: 8 }}>
        <Text style={[styles.label, { color: theme.colors.textPrimary }]}>
          {access === 'unlocked'
            ? t('settings.proUnlockedTitle')
            : t('settings.proLockedTitle')}
        </Text>
        <Text style={{ color: theme.colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
          {access === 'unlocked'
            ? t('settings.proUnlockedBody')
            : t('settings.proLockedBody')}
        </Text>
        {access !== 'unlocked' ? (
          <View style={{ marginTop: 4 }}>
            <BigButton
              title={t('settings.proButton')}
              variant="secondary"
              onPress={() =>
                openPaywallFromTab(navigation, {
                  triggerSource: 'settings_screen',
                  intent: { kind: 'calibration' },
                })
              }
            />
          </View>
        ) : null}
      </Card>

      {/* 评分 / 反馈 / 更多工具 */}
      <Text style={[styles.groupTitle, { color: theme.colors.textSecondary }]}>
        {t('settings.sectionSupport')}
      </Text>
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
    fontSize: 15,
    fontWeight: '600',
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
    gap: 12,
  },
  buttonPair: {
    flexDirection: 'row',
    gap: 8,
  },
});
