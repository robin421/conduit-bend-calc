import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  createCustomSpec,
  defaultBenderSpec,
  displaySpecName,
  legacySizeToSpec,
  isHookDatum,
  resolveSpecKey,
  specKey,
} from '../calculators/geometry/benderSpecs';
import { calculateStubUpMark } from '../calculators/geometry/geometry';
import { stubWarnings } from '../calculators/warnings/warnings';
import BenderRow from '../components/benderRow';
import BenderStatusBanner from '../components/benderStatusBanner';
import BigButton from '../components/bigButton';
import Card from '../components/card';
import ConduitTypeToggle from '../components/conduitTypeToggle';
import BendGuide from '../components/bendGuide';
import type { DiagramInput } from '../calculators/diagrams/diagrams.ts';
import ExpectedActualFeedback from '../components/expectedActualFeedback';
import FeasibilityPanel from '../components/feasibilityPanel';
import WebCalcShell from '../components/webCalcShell';
import ImperialInput from '../components/imperialInput';
import QuickUnitToggle from '../components/quickUnitToggle';
import ResultActions from '../components/resultActions';
import { conduitSizeForSpec } from '../lib/conduitSize';
import { PostCalcCtaCard } from '../components/playStoreCta';
import ResultGroup from '../components/resultGroup';
import WarningBar from '../components/warningBar';
import { stubFeasibility } from '../calculators/feasibility/feasibility';
import { useI18n } from '../i18n';
import { useBenderSpec } from '../lib/benderSpecStore';
import { useBenderProfiles } from '../lib/benderProfileStore';
import { useProAccess } from '../lib/proStore';
import {
  applyCalibrationOffset,
  findFirstSpecByConduitType,
  matchesConduitType,
} from '../lib/profile';
import type { ConduitType } from '../lib/profile';
import { useCustomSpecs } from '../lib/customSpecs';
import {
  createHistoryId,
  formatHistoryTime,
  loadHistory,
  useHistoryAutoSave,
} from '../lib/history';
import { trackEvent, useCalculatorAnalytics } from '../lib/analytics';
import { useFirebaseCalculationCompleted } from '../lib/firebase';
import { useReviewOnSuccessfulCalc } from '../lib/inAppReview';
import { buildStubCopyText } from '../lib/copyResult';
import { useScreenMemory } from '../lib/screenMemory';
import { useUnitSystem } from '../lib/unitStore';
import { formatLength, formatMeasurement } from '../lib/units';
import type { HistoryEntry } from '../lib/historyStore';
import type { CalcStackParamList } from '../navigation/calcStack';
import { useTheme } from '../theme';

type Props = NativeStackScreenProps<CalcStackParamList, 'Stub'>;

export default function StubScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const { t } = useI18n();
  const focused = useIsFocused();
  const { unit, setUnit } = useUnitSystem();
  const [memory, setMemory] = useScreenMemory('stub', { heightText: '' });
  const { heightText } = memory;
  const [heightInches, setHeightInches] = useState<number | null>(null);
  const { spec, setSpec, loaded: specLoaded } = useBenderSpec();
  const { specs: customSpecs, ready: customSpecsReady } = useCustomSpecs();
  const { activeProfile } = useBenderProfiles();
  const { access } = useProAccess();

  /** 材质跟随已保存的弯管器，约束本屏规格选择。 */
  const [conduitType, setConduitType] = useState<ConduitType>(() => matchesConduitType(spec.conduit, 'Rigid') ? 'Rigid' : 'EMT');
  const materialInitialized = useRef(false);

  const setHeightText = useCallback(
    (text: string) => setMemory((prev) => ({ ...prev, heightText: text })),
    [setMemory],
  );

  const backfill = route.params?.backfill;
  const appliedBackfill = useRef<typeof backfill>(undefined);

  // 材质与当前全局规格不一致时，自动切到该材质的第一个预设规格。
  // 注：历史回填（含 v1.0.x legacy）在后面单独处理，会覆盖这里的选择。
  useEffect(() => {
    if (!focused) {
      materialInitialized.current = false;
      return;
    }
    if (!specLoaded) return;
    if (!materialInitialized.current) {
      materialInitialized.current = true;
      setConduitType(matchesConduitType(spec.conduit, 'Rigid') ? 'Rigid' : 'EMT');
      return;
    }
    if (matchesConduitType(spec.conduit, conduitType)) {
      return;
    }
    const next = findFirstSpecByConduitType(conduitType);
    if (next) {
      setSpec(next);
    }
  }, [conduitType, spec, setSpec, specLoaded, focused]);

  const handleConduitTypeChange = useCallback((next: ConduitType) => {
    setConduitType(next);
  }, []);

  useEffect(() => {
    if (!focused || !backfill || !customSpecsReady || appliedBackfill.current === backfill) {
      return;
    }
    appliedBackfill.current = backfill;
    noteReviewInteraction.reset();
    if (backfill.heightText !== undefined) {
      setHeightText(backfill.heightText);
    }
    if (backfill.specKey) {
      const resolved = resolveSpecKey(backfill.specKey, customSpecs);
      if (resolved) {
        setConduitType(matchesConduitType(resolved.conduit, 'Rigid') ? 'Rigid' : 'EMT');
        setSpec(resolved);
        return;
      }
    }
    // 兼容 v1.0.x 历史记录（当时按 EMT 规格 / 手填 take-up 选择）
    if (backfill.selectedSize) {
      setSpec(legacySizeToSpec(backfill.selectedSize));
    } else if (backfill.takeUpText) {
      const typed = Number(backfill.takeUpText.trim());
      if (Number.isFinite(typed) && typed > 0) {
        const custom = createCustomSpec(
          'Manual take-up',
          defaultBenderSpec().centerlineRadius,
          typed,
        );
        if (custom) {
          setSpec(custom);
        }
      }
    }
  }, [backfill, customSpecs, customSpecsReady, focused]);

  // 经由几何引擎：mark = H − takeUp，take-up 取自所选规格（D2 配对存储）
  const markPoint = useMemo(() => {
    if (heightInches === null) {
      return null;
    }
    return calculateStubUpMark(heightInches, spec);
  }, [heightInches, spec]);

  const diagramInput = useMemo<DiagramInput | null>(() => {
    if (markPoint === null || heightInches === null) {
      return null;
    }
    return { kind: 'stub', unit, stubHeight: heightInches, markPoint };
  }, [markPoint, heightInches, unit]);

  const warnings = useMemo(() => {
    if (heightInches === null) {
      return [];
    }
    return stubWarnings(heightInches, spec);
  }, [heightInches, spec]);

  const feasibility = useMemo(() => {
    if (heightInches === null) {
      return null;
    }
    return stubFeasibility(heightInches, spec, unit);
  }, [heightInches, spec, unit]);

  const historyEntry = useMemo<HistoryEntry | null>(() => {
    if (markPoint === null || heightInches === null) {
      return null;
    }
    return {
      id: createHistoryId(),
      kind: 'stub',
      title: '90° Stub',
      inputSummary: `${heightText.trim()} · ${displaySpecName(spec)}`,
      resultSummary: `Mark at ${formatLength(markPoint, unit)}`,
      timestamp: Date.now(),
      params: { heightText, specKey: specKey(spec), unit },
      signature: `stub|${heightInches}|${specKey(spec)}|${unit}`,
    };
  }, [heightInches, heightText, markPoint, spec, unit]);

  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  const activeSignature = focused ? historyEntry?.signature ?? null : null;
  useHistoryAutoSave(historyEntry, 800, focused);
  const noteReviewInteraction = useReviewOnSuccessfulCalc(activeSignature, feasibility?.status);
  useCalculatorAnalytics('stub', activeSignature, { unitSystem });
  useFirebaseCalculationCompleted('stub', activeSignature, { unitSystem, unitMode: unit, conduitSize: conduitSizeForSpec(spec) });

  const [recentBends, setRecentBends] = useState<HistoryEntry[]>([]);

  useEffect(() => {
    let active = true;
    void loadHistory()
      .then((list) => {
        if (active) {
          const stubs = list.filter((item) => item.kind === 'stub').slice(0, 3);
          setRecentBends(stubs);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [historyEntry?.signature]);

  const handleRefillRecentBend = useCallback(
    (entry: HistoryEntry) => {
      noteReviewInteraction.reset();
      setUnit(entry.params.unit ?? 'fractional');
      if (entry.params?.heightText !== undefined) {
        setHeightText(entry.params.heightText);
      }
      if (entry.params?.specKey) {
        const resolved = resolveSpecKey(entry.params.specKey, customSpecs);
        if (resolved) {
          setConduitType(matchesConduitType(resolved.conduit, 'Rigid') ? 'Rigid' : 'EMT');
        setSpec(resolved);
          return;
        }
      }
      if (entry.params?.selectedSize) {
        setSpec(legacySizeToSpec(entry.params.selectedSize));
      }
    },
    [customSpecs, setHeightText, setSpec, setUnit, noteReviewInteraction],
  );

  const handleClear = useCallback(() => {
    setMemory({ heightText: '' });
    setHeightInches(null);
  }, [setMemory]);

  let hint: string | undefined;
  if (heightInches === null) {
    hint = t('calc.enterValuesHint');
  } else if (markPoint === null) {
    hint = t('stub.mustExceedTakeUp');
  }

  const calibratedMark =
    markPoint !== null ? applyCalibrationOffset(markPoint, activeProfile) : null;
  const markMeasurement =
    calibratedMark !== null ? formatMeasurement(calibratedMark, unit) : undefined;
  const takeUpMeasurement = formatMeasurement(spec.takeUp, unit);
  const copyText = calibratedMark !== null
    ? buildStubCopyText({ sizeLabel: spec.conduit, takeUp: spec.takeUp, mark: calibratedMark, unit })
    : null;

  const leftColumn = (
    <Card style={{ padding: theme.spacing.sm }}>
      <QuickUnitToggle />
      <View style={{ marginTop: theme.spacing.xs }}>
        <BenderRow
          spec={spec}
          onPress={() =>
            navigation.navigate('Bender', { conduitTypeFilter: conduitType })
          }
        />
      </View>
      <View style={{ marginTop: theme.spacing.sm }}>
        <ConduitTypeToggle
          value={conduitType}
          onChange={(next) => { noteReviewInteraction(); handleConduitTypeChange(next); }}
        />
      </View>

      <View style={{ marginTop: theme.spacing.sm }}>
        <Text
          style={{
            color: theme.colors.textSecondary,
            fontSize: theme.fontSize.secondary,
            marginBottom: theme.spacing.xs,
          }}
        >
          {t('stub.quickEmtPresets')}
        </Text>
        <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
          {(['1/2', '3/4', '1'] as const).map((sz) => {
            const isSelected =
              spec.conduit.includes(`${sz}"`) && conduitType === 'EMT';
            return (
              <View key={sz} style={{ flex: 1 }}>
                <BigButton
                  title={`${sz}" EMT`}
                  size="selection"
                  selected={isSelected}
                  onPress={() => {
                    setConduitType('EMT');
                    setSpec(legacySizeToSpec(sz));
                  }}
                />
              </View>
            );
          })}
        </View>
      </View>

      <View style={{ marginTop: theme.spacing.sm }}>
        <ImperialInput
          label={t('stub.targetHeight')}
          value={heightText}
          onChangeText={(text) => { noteReviewInteraction(); setHeightText(text); }}
          onParsedChange={setHeightInches}
          unit={unit}
          placeholder={unit === 'metric' ? t('placeholder.mm300') : t('placeholder.inch12')}
        />
        <View
          style={{
            marginTop: theme.spacing.xs,
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 6,
            alignItems: 'center',
          }}
        >
          <Text
            style={{
              color: theme.colors.textSecondary,
              fontSize: theme.fontSize.secondary,
              marginRight: 2,
            }}
          >
            {t('calc.presets')}
          </Text>
          {(unit === 'metric'
            ? (['150', '250', '300', '450', '600'] as const)
            : (['6', '10', '12', '18', '24'] as const)
          ).map((h) => {
            const isSelected =
              heightText.trim() === h ||
              heightText.trim() === `${h}"` ||
              heightText.trim() === `${h} mm`;
            return (
              <Pressable
                key={h}
                accessibilityRole="button"
                onPress={() => { noteReviewInteraction(); setHeightText(h); }}
                style={[
                  styles.quickPresetChip,
                  {
                    backgroundColor: isSelected
                      ? theme.colors.controlAccent
                      : theme.colors.card,
                    borderColor: isSelected
                      ? theme.colors.accentText
                      : theme.colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.quickPresetText,
                    {
                      color: isSelected
                        ? theme.colors.onControlAccent
                        : theme.colors.textPrimary,
                    },
                  ]}
                >
                  {unit === 'metric' ? `${h}mm` : `${h}"`}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Card>
  );

  const rightColumn = (
    <>
      <ResultGroup
        hero={{
          label: t('stub.markLocationShort'),
          value: markMeasurement?.value,
          unit: markMeasurement?.unit,
        }}
        rows={[{ label: t('stub.takeUp'), value: takeUpMeasurement.value, unit: takeUpMeasurement.unit }]}
        hint={hint}
      />
      {activeSignature ? <PostCalcCtaCard pageSlug="Stub" /> : null}

      <WarningBar warnings={warnings} />

      <FeasibilityPanel
        result={feasibility}
        isPro={access === 'unlocked'}
        unit={unit}
        onCheckFeasibility={() =>
          navigation.navigate('Paywall', { triggerSource: 'stub_feasibility', intent: { kind: 'feasibility', screen: 'Stub' } })
        }
      />

      {diagramInput ? (
        <BendGuide
          input={diagramInput}
          summary={
            feasibility?.status !== 'impossible' && calibratedMark !== null
              ? t('stub.guideSummary', {
                  mark: formatLength(calibratedMark, unit),
                  datum: isHookDatum(spec) ? t('stub.datumHook') : t('stub.datumArrow'),
                })
              : undefined
          }
        />
      ) : null}
      {recentBends.length > 0 ? (
        <Card style={{ padding: theme.spacing.sm }}>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: theme.spacing.xs,
            }}
          >
            <Text
              style={{
                color: theme.colors.textSecondary,
                fontSize: theme.fontSize.secondary,
                fontWeight: theme.fontWeight.semibold,
              }}
            >
              {t('stub.recentBends')}
            </Text>
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => (navigation.getParent() as any)?.navigate('History')}
            >
              <Text
                style={{
                  color: theme.colors.accentText,
                  fontSize: theme.fontSize.secondary,
                }}
              >
                {t('calc.viewAll')}
              </Text>
            </Pressable>
          </View>
          <View style={{ gap: theme.spacing.xs }}>
            {recentBends.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                onPress={() => handleRefillRecentBend(item)}
                style={[
                  styles.recentBendItem,
                  {
                    backgroundColor: theme.colors.background,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      color: theme.colors.textPrimary,
                      fontSize: theme.fontSize.body,
                      fontWeight: theme.fontWeight.medium,
                    }}
                  >
                    {item.inputSummary}
                  </Text>
                  <Text
                    style={{
                      color: theme.colors.textSecondary,
                      fontSize: theme.fontSize.secondary,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {formatHistoryTime(item.timestamp)}
                  </Text>
                </View>
                <Text
                  style={{
                    color: theme.colors.accentText,
                    fontSize: theme.fontSize.body,
                    fontWeight: theme.fontWeight.semibold,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {item.resultSummary}
                </Text>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}

      <BenderStatusBanner
        profile={activeProfile}
        isPro={access === 'unlocked'}
        showCalibrateCta={markPoint !== null}
        onCalibrate={() => {
          trackEvent('calibration_cta_click', { source: 'stub_result' });
          navigation.navigate('GuidedCalibration', { entrySource: 'stub_calibration' });
        }}
      />
      <ExpectedActualFeedback
        profile={activeProfile}
        expectedInches={calibratedMark}
        label={t('stub.markLocationShort')}
        unit={unit}
      />

      <ResultActions copyText={copyText} toolName="stub" onClear={handleClear} />
    </>
  );

  return <WebCalcShell title={t('home.tool.stub.name')} left={leftColumn} right={rightColumn} />;
}

const styles = StyleSheet.create({
  quickPresetChip: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  quickPresetText: {
    fontSize: 13,
    fontWeight: '600',
  },
  recentBendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
