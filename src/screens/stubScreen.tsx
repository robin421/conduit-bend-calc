import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { stubFeasibility } from '../calculators/feasibility/feasibility';
import {
  createCustomSpec,
  defaultBenderSpec,
  displaySpecName,
  isHookDatum,
  legacySizeToSpec,
  resolveSpecKey,
  specKey,
} from '../calculators/geometry/benderSpecs';
import { calculateStubUpMark } from '../calculators/geometry/geometry';
import { stubWarnings } from '../calculators/warnings/warnings';
import type { DiagramInput } from '../calculators/diagrams/diagrams.ts';
import { extractTradeSize } from '../components/benderQuickSheetHelpers';
import BendGuide from '../components/bendGuide';
import BendWorkbenchShell from '../components/bendWorkbenchShell';
import Card from '../components/card';
import { PostCalcCtaCard } from '../components/playStoreCta';
import { conduitSizeForSpec } from '../lib/conduitSize';
import FieldTelemetryCard from '../components/fieldTelemetryCard';
import FractionField from '../components/fractionField';
import WarningBar from '../components/warningBar';
import { useI18n } from '../i18n';
import { useCalculatorAnalytics } from '../lib/analytics';
import { setActiveProfile, useBenderProfiles } from '../lib/benderProfileStore';
import { useBenderSpec } from '../lib/benderSpecStore';
import { buildStubCopyText } from '../lib/copyResult';
import { useCustomSpecs } from '../lib/customSpecs';
import { useFirebaseCalculationCompleted } from '../lib/firebase';
import { trackGrowthEvent } from '../lib/growth';
import { createHistoryId, saveHistory, useHistoryAutoSave } from '../lib/history';
import type { HistoryEntry } from '../lib/historyStore';
import { useProHint } from '../lib/proHint';
import BendResultAction from '../components/bendResultAction';
import { useReviewOnSuccessfulCalc } from '../lib/inAppReview';
import { saveLastBendRoute } from '../lib/lastBendStore';
import { useWorkbenchTracking } from '../lib/useWorkbenchTracking';
import { applyCalibrationOffset, matchesConduitType } from '../lib/profile';
import { useProAccess } from '../lib/proStore';
import { useWorkbenchMemory } from '../lib/screenMemory';
import {
  formatLength,
  formatMeasurement,
  formatTotalInchesHint,
  parseFieldValue,
  type UnitSystem,
} from '../lib/units';
import { useUnitSystem } from '../lib/unitStore';
import type { CalcStackParamList } from '../navigation/calcStack';
import { useTheme } from '../theme';

type Props = NativeStackScreenProps<CalcStackParamList, 'Stub'>;

const IMPERIAL_PRESETS = ['8', '10', '12', '18', '24'] as const;
const METRIC_PRESETS = ['200', '250', '300', '450', '600'] as const;
const STUB_LENGTH_KEYS = ['heightText'] as const;

export default function StubScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const { t } = useI18n();
  const focused = useIsFocused();
  const { unit } = useUnitSystem();

  const [memory, setMemory] = useWorkbenchMemory(
    'stub',
    {
      heightText: unit === 'metric' ? '300' : '12"',
      inputUnit: unit as UnitSystem,
    },
    unit,
    STUB_LENGTH_KEYS,
  );
  const { heightText } = memory;
  // 渲染时直接解析：换弯形、换单位的那一帧就是最终数值，不会先显示旧值再跳一下。
  const heightInches = useMemo(() => parseFieldValue(heightText, unit), [heightText, unit]);
  const [userTouched, setUserTouched] = useState<boolean>(
    () => Boolean(route.params?.backfill),
  );

  const { spec, setSpec } = useBenderSpec();
  const { specs: customSpecs, ready: customSpecsReady } = useCustomSpecs();
  const { activeProfile, userProfiles } = useBenderProfiles();
  const { access } = useProAccess();

  useEffect(() => {
    if (focused) {
      saveLastBendRoute('Stub');
    }
  }, [focused]);

  const setHeightText = useCallback(
    (text: string) => {
      setUserTouched(true);
      setMemory((prev) => ({ ...prev, heightText: text }));
    },
    [setMemory],
  );

  const backfill = route.params?.backfill;
  const appliedBackfill = useRef<typeof backfill>(undefined);

  // 画出来之前就填好历史数值，否则会先闪一帧本页原来的输入。
  useLayoutEffect(() => {
    if (!focused || !backfill || !customSpecsReady || appliedBackfill.current === backfill) {
      return;
    }
    appliedBackfill.current = backfill;
    setUserTouched(true);
    noteReviewInteraction.reset();
    if (backfill.heightText !== undefined) {
      setMemory((prev) => ({
        ...prev,
        inputUnit: backfill.unit ?? unit,
        heightText: backfill.heightText ?? prev.heightText,
      }));
    }
    if (backfill.specKey) {
      const resolved = resolveSpecKey(backfill.specKey, customSpecs);
      if (resolved) {
        setSpec(resolved);
        return;
      }
    }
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
        if (custom) setSpec(custom);
      }
    }
  }, [backfill, customSpecs, customSpecsReady, focused, setMemory, setSpec, unit]);

  const markPoint = useMemo(() => {
    if (heightInches === null) return null;
    return calculateStubUpMark(heightInches, spec);
  }, [heightInches, spec]);

  const calibratedMark =
    markPoint !== null ? applyCalibrationOffset(markPoint, activeProfile) : null;

  const diagramInput = useMemo<DiagramInput | null>(() => {
    if (calibratedMark === null || heightInches === null) return null;
    return {
      kind: 'stub',
      unit,
      datum: isHookDatum(spec) ? 'hook' : 'arrow',
      stubHeight: heightInches,
      markPoint: calibratedMark,
      takeUp: spec.takeUp,
    };
  }, [calibratedMark, heightInches, spec, unit]);

  const warnings = useMemo(() => {
    if (heightInches === null) return [];
    return stubWarnings(heightInches, spec);
  }, [heightInches, spec]);

  const feasibility = useMemo(() => {
    if (heightInches === null) return null;
    return stubFeasibility(heightInches, spec, unit);
  }, [heightInches, spec, unit]);

  const historyEntry = useMemo<HistoryEntry | null>(() => {
    if (!userTouched || calibratedMark === null || heightInches === null) return null;
    const calTag =
      Math.abs(activeProfile.calibrationOffset) > 1e-6
        ? `|cal:${activeProfile.calibrationOffset}`
        : '';
    return {
      id: createHistoryId(),
      kind: 'stub',
      title: '90° Stub',
      inputSummary: `${heightText.trim()} · ${displaySpecName(spec)}`,
      resultSummary: `Mark at ${formatLength(calibratedMark, unit)}`,
      timestamp: Date.now(),
      params: { heightText, specKey: specKey(spec), unit },
      signature: `stub|${heightInches}|${specKey(spec)}|${unit}${calTag}`,
    };
  }, [activeProfile.calibrationOffset, calibratedMark, heightInches, heightText, spec, unit, userTouched]);

  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  const activeSignature = focused && userTouched ? historyEntry?.signature ?? null : null;
  useHistoryAutoSave(historyEntry, undefined, focused && userTouched);
  const noteReviewInteraction = useReviewOnSuccessfulCalc(activeSignature, feasibility?.status);
  const hint = useProHint(activeSignature, Boolean(feasibility));
  const tight = feasibility?.status === 'tight';
  useWorkbenchTracking({
    route: 'Stub',
    focused,
    specKeyValue: specKey(spec),
    activeSignature,
    onUserTouched: () => setUserTouched(true),
    onReviewInteraction: noteReviewInteraction,
  });
  useCalculatorAnalytics('stub', activeSignature, { unitSystem });
  useFirebaseCalculationCompleted('stub', activeSignature, { unitSystem, unitMode: unit, conduitSize: conduitSizeForSpec(spec) });

  let emptyHint: string | undefined;
  if (heightInches === null) {
    emptyHint = t('calc.enterValuesHint');
  } else if (markPoint === null) {
    emptyHint = t('stub.mustExceedTakeUp');
  }

  const markMeasurement =
    calibratedMark !== null ? formatMeasurement(calibratedMark, unit) : undefined;
  const targetMeasurement =
    heightInches !== null ? formatMeasurement(heightInches, unit) : undefined;
  const takeUpMeasurement = formatMeasurement(spec.takeUp, unit);
  const markSub =
    calibratedMark !== null
      ? formatTotalInchesHint(calibratedMark, unit) ?? t('workbench.fromEnd')
      : undefined;
  const copyText =
    calibratedMark !== null
      ? buildStubCopyText({
          sizeLabel: spec.conduit,
          takeUp: spec.takeUp,
          mark: calibratedMark,
          unit,
        })
      : null;

  const datumShort = isHookDatum(spec)
    ? t('benderSheet.datumHook')
    : t('benderSheet.datumArrow');

  const presets = unit === 'metric' ? METRIC_PRESETS : IMPERIAL_PRESETS;
  const c = theme.colors;

  const telemetry = (
    <FieldTelemetryCard
      heroLabel={t('workbench.markAt')}
      heroValue={markMeasurement?.value}
      heroUnit={markMeasurement?.unit}
      heroSubvalue={markSub}
      secondary={[
        {
          label: t('workbench.targetStub'),
          value: targetMeasurement?.value,
          unit: targetMeasurement?.unit,
          accent: false,
        },
        {
          label: t('workbench.takeUpShort'),
          value: takeUpMeasurement.value,
          unit: takeUpMeasurement.unit,
          accent: true,
        },
      ]}
      feasibility={feasibility}
      isPro={access === 'unlocked'}
      unit={unit}
      onUnlockProFeasibility={() =>
        navigation.navigate('Paywall', {
          triggerSource: 'stub_feasibility',
          intent: { kind: 'feasibility', screen: 'Stub' },
        })
      }
      marksRow={[{ tag: t('workbench.datumShort'), value: datumShort, accent: true }]}
      rulerInches={calibratedMark}
      copyText={copyText}
      onSaveHistory={historyEntry ? () => { void saveHistory(historyEntry, 'manual'); } : null}
      toolName="stub"
      emptyHint={emptyHint}
    />
  );

  const diagram = diagramInput ? (
    <BendGuide
      input={diagramInput}
      height={214}
      toolName="stub"
      summary={
        feasibility?.status !== 'impossible' && calibratedMark !== null
          ? t('stub.guideSummary', {
              mark: formatLength(calibratedMark, unit),
              datum: isHookDatum(spec) ? t('stub.datumHook') : t('stub.datumArrow'),
            })
          : undefined
      }
    />
  ) : null;

  const controls = (
    <Card style={styles.controlCard}>
      <FractionField
        label={t('stub.targetHeight')}
        value={heightText}
        toolName="stub"
        disableUnitSanitize
        onChangeText={(text) => {
          noteReviewInteraction();
          setHeightText(text);
        }}
        unit={unit}
        placeholder={unit === 'metric' ? t('placeholder.mm300') : t('placeholder.inch12')}
      />

      {/* 常用目标高度预设芯片 */}
      <View style={styles.presetRow}>
        {presets.map((h) => {
          const clean = heightText.trim().replace(/["\s]|mm$/g, '');
          const isSelected = clean === h;
          return (
            <Pressable
              key={h}
              accessibilityRole="button"
              onPress={() => {
                noteReviewInteraction();
                setHeightText(unit === 'metric' ? h : `${h}"`);
              }}
              style={[
                styles.chip,
                isSelected
                  ? { backgroundColor: `${c.accent}2E`, borderColor: c.accent }
                  : { backgroundColor: c.chipBackground, borderColor: c.chipBorder },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: c.textPrimary, fontWeight: isSelected ? '700' : '600' },
                ]}
              >
                {unit === 'metric' ? `${h}mm` : `${h}"`}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* 单行超紧凑常用 EMT 手弯快捷切换（精确匹配管径，优先保留同规格已校准档案） */}
      <View style={styles.quickSizeRow}>
        {(['1/2', '3/4', '1'] as const).map((sz) => {
          const isSelected =
            extractTradeSize(spec.conduit) === `${sz}"` &&
            matchesConduitType(spec.conduit, 'EMT');
          return (
            <Pressable
              key={sz}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              onPress={() => {
                noteReviewInteraction();
                setUserTouched(true);
                const calibratedMatch = userProfiles.find(
                  (p) =>
                    p.source === 'calibrated' &&
                    p.conduitType.trim().toLowerCase() === 'emt' &&
                    p.conduitSize.trim() === `${sz}"`,
                );
                if (calibratedMatch) {
                  setActiveProfile(calibratedMatch.id);
                } else {
                  setSpec(legacySizeToSpec(sz));
                }
                trackGrowthEvent('bender_changed', {
                  source: 'stub_quick',
                  mode: 'EMT',
                  action: calibratedMatch ? 'calibrated' : 'preset',
                });
              }}
              style={[
                styles.sizeBtn,
                isSelected
                  ? { backgroundColor: c.controlAccent, borderColor: c.controlAccent }
                  : { backgroundColor: c.chipBackground, borderColor: c.chipBorder },
              ]}
            >
              <Text
                style={{
                  color: isSelected ? c.onControlAccent : c.textPrimary,
                  fontSize: 13,
                  fontWeight: isSelected ? '700' : '600',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {`${sz}" EMT`}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );

  return (
    <BendWorkbenchShell
      activeRoute="Stub"
      title={t('home.tool.stub.name')}
      telemetry={telemetry}
      warnings={warnings.length > 0 ? <WarningBar warnings={warnings} /> : undefined}
      resultAction={hint.visible ? (
        <BendResultAction tool="stub" label={t(tight ? 'stub.hint.tight' : 'stub.hint.title')}
          hint={t(tight ? 'stub.hint.tightBody' : 'stub.hint.body')}
          onDismiss={hint.dismiss}
          onPress={() => {
            hint.dismiss();
            if (tight) navigation.navigate('Paywall', {
              triggerSource: 'stub_feasibility', intent: { kind: 'feasibility', screen: 'Stub' },
            });
            else navigation.navigate('GuidedCalibration', { entrySource: 'stub_calibration' });
          }} />
      ) : null}
      diagram={diagram}
      controls={controls}
      extra={activeSignature ? <PostCalcCtaCard pageSlug="Stub" /> : undefined}
    />
  );
}

const styles = StyleSheet.create({
  controlCard: {
    padding: 11,
    gap: 10,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    minHeight: 33,
    paddingHorizontal: 10,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
  },
  quickSizeRow: {
    flexDirection: 'row',
    gap: 6,
  },
  sizeBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
