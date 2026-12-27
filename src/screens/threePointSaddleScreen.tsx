import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  threePointSaddleFeasibility,
  type FeasibilityStatus,
} from '../calculators/feasibility/feasibility';
import {
  isHookDatum,
  resolveSpecKey,
  specKey,
} from '../calculators/geometry/benderSpecs';
import { calculateThreePointSaddle } from '../calculators/saddle/saddle';
import { threePointSaddleWarnings } from '../calculators/warnings/warnings';
import type { DiagramInput } from '../calculators/diagrams/diagrams.ts';
import AngleBar from '../components/angleBar';
import BendGuide from '../components/bendGuide';
import BendWorkbenchShell from '../components/bendWorkbenchShell';
import Card from '../components/card';
import { PostCalcCtaCard } from '../components/playStoreCta';
import { conduitSizeForSpec } from '../lib/conduitSize';
import FieldTelemetryCard from '../components/fieldTelemetryCard';
import FractionField from '../components/fractionField';
import WarningBar from '../components/warningBar';
import { OFFSET_ANGLES, type OffsetAngle } from '../constants';
import { useI18n } from '../i18n';
import { useCalculatorAnalytics } from '../lib/analytics';
import { useBenderProfiles } from '../lib/benderProfileStore';
import { useBenderSpec } from '../lib/benderSpecStore';
import { buildThreePointSaddleCopyText } from '../lib/copyResult';
import { useCustomSpecs } from '../lib/customSpecs';
import { useFirebaseCalculationCompleted } from '../lib/firebase';
import { createHistoryId, saveHistory, useHistoryAutoSave } from '../lib/history';
import type { HistoryEntry } from '../lib/historyStore';
import { useReviewOnSuccessfulCalc } from '../lib/inAppReview';
import { saveLastBendRoute } from '../lib/lastBendStore';
import { useWorkbenchTracking } from '../lib/useWorkbenchTracking';
import { applyCalibrationOffset } from '../lib/profile';
import { useProAccess } from '../lib/proStore';
import {
  reusableObstacleHeight,
  setSharedObstacleHeight,
  useSharedObstacleHeight,
  useWorkbenchMemory,
} from '../lib/screenMemory';
import {
  formatInputValueForUnit,
  formatLength,
  formatMeasurement,
  formatTotalInchesHint,
  parseFieldValue,
  type UnitSystem,
} from '../lib/units';
import { useUnitSystem } from '../lib/unitStore';
import type { CalcStackParamList } from '../navigation/calcStack';
import { useTheme } from '../theme';

type Props = NativeStackScreenProps<CalcStackParamList, 'ThreePointSaddle'>;

const DEFAULT_ANGLE: OffsetAngle = 45;
const IMPERIAL_PRESETS = ['2', '3', '4', '6', '8'] as const;
const METRIC_PRESETS = ['50', '75', '100', '150', '200'] as const;
const SADDLE3_LENGTH_KEYS = ['heightText'] as const;

export default function ThreePointSaddleScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const { t } = useI18n();
  const focused = useIsFocused();
  const { unit } = useUnitSystem();

  const [memory, setMemory] = useWorkbenchMemory(
    'threePointSaddle',
    {
      heightText: unit === 'metric' ? '100' : '4"',
      angle: DEFAULT_ANGLE,
      inputUnit: unit as UnitSystem,
    },
    unit,
    SADDLE3_LENGTH_KEYS,
  );
  const { heightText, angle } = memory;
  // 渲染时直接解析：换弯形、换单位的那一帧就是最终数值，不会先显示旧值再跳一下。
  const heightInches = useMemo(() => parseFieldValue(heightText, unit), [heightText, unit]);
  const sharedObstacleHeight = useSharedObstacleHeight();
  const [userTouched, setUserTouched] = useState<boolean>(
    () => Boolean(route.params?.backfill),
  );
  const reusableHeight = reusableObstacleHeight(sharedObstacleHeight, heightInches, userTouched);

  const { spec, setSpec } = useBenderSpec();
  const { specs: customSpecs, ready: customSpecsReady } = useCustomSpecs();
  const { activeProfile } = useBenderProfiles();
  const { access } = useProAccess();

  useEffect(() => {
    if (focused) {
      saveLastBendRoute('ThreePointSaddle');
    }
  }, [focused]);

  const setHeightText = useCallback(
    (text: string) => {
      setUserTouched(true);
      setMemory((prev) => ({ ...prev, heightText: text }));
    },
    [setMemory],
  );
  const setAngle = useCallback(
    (value: OffsetAngle) => {
      setUserTouched(true);
      setMemory((prev) => ({ ...prev, angle: value }));
    },
    [setMemory],
  );

  useEffect(() => {
    if (focused && userTouched && heightInches !== null) {
      setSharedObstacleHeight(heightInches);
    }
  }, [focused, heightInches, userTouched]);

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
    setMemory((prev) => ({
      ...prev,
      inputUnit: backfill.unit ?? unit,
      ...(backfill.heightText !== undefined ? { heightText: backfill.heightText ?? prev.heightText } : {}),
      ...(backfill.angle !== undefined ? { angle: backfill.angle ?? prev.angle } : {}),
    }));
    if (backfill.specKey) {
      const resolved = resolveSpecKey(backfill.specKey, customSpecs);
      if (resolved) setSpec(resolved);
    }
  }, [backfill, customSpecs, customSpecsReady, focused, setMemory, setSpec, unit]);

  const result = useMemo(() => {
    if (heightInches === null) return null;
    return calculateThreePointSaddle(heightInches, angle, spec.centerlineRadius);
  }, [angle, heightInches, spec]);

  const calibratedSpacing =
    result !== null ? applyCalibrationOffset(result.markSpacingInches, activeProfile) : null;

  const feasibility = useMemo(() => {
    if (!result) return null;
    return threePointSaddleFeasibility(result.markSpacingInches, angle, spec, unit);
  }, [angle, result, spec, unit]);

  const feasibilityByAngle = useMemo(() => {
    if (heightInches === null) return undefined;
    const map: Partial<Record<OffsetAngle, FeasibilityStatus>> = {};
    for (const a of OFFSET_ANGLES) {
      const r = calculateThreePointSaddle(heightInches, a, spec.centerlineRadius);
      if (r) {
        map[a] = threePointSaddleFeasibility(r.markSpacingInches, a, spec, unit).status;
      }
    }
    return map;
  }, [heightInches, spec, unit]);

  const diagramInput = useMemo<DiagramInput | null>(() => {
    if (!result || heightInches === null) return null;
    return {
      kind: 'saddle3',
      unit,
      datum: isHookDatum(spec) ? 'hook' : 'arrow',
      height: heightInches,
      sideSpacingDisplay: calibratedSpacing ?? result.markSpacingInches,
      thetaDeg: angle,
      shrinkDisplay: result.shrinkInches,
    };
  }, [result, heightInches, angle, unit, spec, calibratedSpacing]);

  const warnings = useMemo(() => {
    if (!result) return [];
    return threePointSaddleWarnings(result.markSpacingInches, angle, spec);
  }, [angle, result, spec]);

  const historyEntry = useMemo<HistoryEntry | null>(() => {
    if (!userTouched || !result || calibratedSpacing === null || heightInches === null) return null;
    const calTag =
      Math.abs(activeProfile.calibrationOffset) > 1e-6
        ? `|cal:${activeProfile.calibrationOffset}`
        : '';
    return {
      id: createHistoryId(),
      kind: 'threePointSaddle',
      title: '3-Point Saddle',
      inputSummary: `${heightText.trim()} · ${angle}°`,
      resultSummary: `Spacing ${formatLength(calibratedSpacing, unit)} · shrink ${formatLength(result.shrinkInches ?? 0, unit)} · span ${formatLength(result.spanInches, unit)}`,
      timestamp: Date.now(),
      params: { heightText, angle, specKey: specKey(spec), unit },
      signature: `three-point-saddle|${heightInches}|${angle}|${specKey(spec)}|${unit}${calTag}`,
    };
  }, [activeProfile.calibrationOffset, angle, calibratedSpacing, heightInches, heightText, result, spec, unit, userTouched]);

  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  const activeSignature = focused && userTouched ? historyEntry?.signature ?? null : null;
  useHistoryAutoSave(historyEntry, undefined, focused && userTouched);
  const noteReviewInteraction = useReviewOnSuccessfulCalc(activeSignature, feasibility?.status);
  useWorkbenchTracking({
    route: 'ThreePointSaddle',
    focused,
    specKeyValue: specKey(spec),
    activeSignature,
    onUserTouched: () => setUserTouched(true),
    onReviewInteraction: noteReviewInteraction,
  });
  useCalculatorAnalytics('saddle3', activeSignature, { unitSystem });
  useFirebaseCalculationCompleted('saddle3', activeSignature, { unitSystem, unitMode: unit, conduitSize: conduitSizeForSpec(spec) });

  const spacingMeasurement =
    calibratedSpacing !== null ? formatMeasurement(calibratedSpacing, unit) : undefined;
  const shrinkMeasurement =
    result && result.shrinkInches !== undefined
      ? formatMeasurement(result.shrinkInches, unit)
      : undefined;
  const copyText =
    result && calibratedSpacing !== null
      ? buildThreePointSaddleCopyText({
          centerAngle: angle,
          sideSpacing: calibratedSpacing,
          span: result.spanInches,
          shrink: result.shrinkInches ?? 0,
          unit,
        })
      : null;

  const sideAng = angle / 2;
  const sideLabel = calibratedSpacing !== null ? formatLength(calibratedSpacing, unit) : '—';
  const presets = unit === 'metric' ? METRIC_PRESETS : IMPERIAL_PRESETS;
  const c = theme.colors;

  const telemetry = (
    <FieldTelemetryCard
      heroLabel={t('workbench.sideSpacing')}
      heroValue={spacingMeasurement?.value}
      heroUnit={spacingMeasurement?.unit}
      heroSubvalue={
        calibratedSpacing !== null
          ? formatTotalInchesHint(calibratedSpacing, unit) ?? undefined
          : undefined
      }
      secondary={[
        {
          label: t('workbench.centerShrink'),
          value: shrinkMeasurement?.value,
          unit: shrinkMeasurement?.unit,
          accent: true,
        },
        {
          label: t('workbench.anglesShort'),
          value: `${sideAng}°/${angle}°/${sideAng}°`,
          accent: false,
        },
      ]}
      feasibility={feasibility}
      isPro={access === 'unlocked'}
      unit={unit}
      onUnlockProFeasibility={() =>
        navigation.navigate('Paywall', {
          triggerSource: 'three_point_saddle_feasibility',
          intent: { kind: 'feasibility', screen: 'ThreePointSaddle' },
        })
      }
      marksRow={
        calibratedSpacing !== null
          ? [
              { tag: 'M1', value: `−${sideLabel}` },
              { tag: 'M2', value: t('calc.center'), accent: true },
              { tag: 'M3', value: `+${sideLabel}` },
            ]
          : []
      }
      rulerInches={calibratedSpacing}
      copyText={copyText}
      onSaveHistory={historyEntry ? () => { void saveHistory(historyEntry, 'manual'); } : null}
      toolName="saddle3"
      emptyHint={t('calc.enterValuesHint')}
    />
  );

  const diagram = diagramInput ? (
    <BendGuide
      input={diagramInput}
      height={208}
      toolName="saddle3"
      summary={
        feasibility?.status !== 'impossible' && result !== null && calibratedSpacing !== null
          ? t('saddle3.guideSummary', {
              shrink: formatLength(result.shrinkInches ?? 0, unit),
              centerAngle: angle,
              sideAngle: sideAng,
              spacing: formatLength(calibratedSpacing, unit),
              datum: isHookDatum(spec) ? t('stub.datumHook') : t('stub.datumArrow'),
            })
          : undefined
      }
    />
  ) : null;

  const controls = (
    <Card style={styles.controlCard}>
      <FractionField
        label={t('calc.obstacleHeight')}
        value={heightText}
        toolName="saddle3"
        disableUnitSanitize
        onChangeText={(text) => {
          noteReviewInteraction();
          setHeightText(text);
        }}
        unit={unit}
        placeholder={unit === 'metric' ? t('placeholder.mm100') : t('placeholder.inch4')}
      />

      <View style={styles.presetRow}>
        {reusableHeight !== null ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              noteReviewInteraction();
              setHeightText(formatInputValueForUnit(reusableHeight, unit));
            }}
            style={[
              styles.chip,
              { backgroundColor: c.surfaceElevated, borderColor: c.accentText },
            ]}
          >
            <Text style={[styles.chipText, { color: c.accentText, fontWeight: '700' }]}>
              {t('workbench.useLastHeight', { value: formatLength(reusableHeight, unit) })}
            </Text>
          </Pressable>
        ) : null}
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

      <AngleBar
        value={angle}
        onChange={(next) => {
          noteReviewInteraction();
          setAngle(next);
        }}
        feasibilityByAngle={feasibilityByAngle}
      />
    </Card>
  );

  return (
    <BendWorkbenchShell
      activeRoute="ThreePointSaddle"
      title={t('home.tool.saddle3.name')}
      telemetry={telemetry}
      warnings={warnings.length > 0 ? <WarningBar warnings={warnings} /> : undefined}
      diagram={diagram}
      controls={controls}
      extra={activeSignature ? <PostCalcCtaCard pageSlug="ThreePointSaddle" /> : undefined}
    />
  );
}

const styles = StyleSheet.create({
  controlCard: {
    padding: 11,
    gap: 9,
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
});
