import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import {
  fourPointSaddleFeasibility,
  type FeasibilityStatus,
} from '../calculators/feasibility/feasibility';
import {
  isHookDatum,
  resolveSpecKey,
  specKey,
} from '../calculators/geometry/benderSpecs';
import { calculateFourPointSaddle } from '../calculators/saddle/saddle';
import { fourPointSaddleWarnings } from '../calculators/warnings/warnings';
import type { DiagramInput } from '../calculators/diagrams/diagrams.ts';
import AngleBar from '../components/angleBar';
import BendGuide from '../components/bendGuide';
import BendWorkbenchShell from '../components/bendWorkbenchShell';
import Card from '../components/card';
import FieldTelemetryCard from '../components/fieldTelemetryCard';
import FractionField from '../components/fractionField';
import WarningBar from '../components/warningBar';
import { OFFSET_ANGLES, type OffsetAngle } from '../constants';
import { useI18n } from '../i18n';
import { useCalculatorAnalytics } from '../lib/analytics';
import { useBenderProfiles } from '../lib/benderProfileStore';
import { useBenderSpec } from '../lib/benderSpecStore';
import { buildSaddleCopyText } from '../lib/copyResult';
import { useCustomSpecs } from '../lib/customSpecs';
import { useFirebaseCalculationCompleted } from '../lib/firebase';
import { createHistoryId, useHistoryAutoSave } from '../lib/history';
import type { HistoryEntry } from '../lib/historyStore';
import { useReviewOnSuccessfulCalc } from '../lib/inAppReview';
import { saveLastBendRoute } from '../lib/lastBendStore';
import { useWorkbenchTracking } from '../lib/useWorkbenchTracking';
import { applyCalibrationOffset } from '../lib/profile';
import { useProAccess } from '../lib/proStore';
import { useScreenMemory } from '../lib/screenMemory';
import {
  formatLength,
  formatMeasurement,
  formatTotalInchesHint,
} from '../lib/units';
import { useUnitSystem } from '../lib/unitStore';
import type { CalcStackParamList } from '../navigation/calcStack';

type Props = NativeStackScreenProps<CalcStackParamList, 'FourPointSaddle'>;

const DEFAULT_ANGLE: OffsetAngle = 30;

export default function FourPointSaddleScreen({ route, navigation }: Props) {
  const { t } = useI18n();
  const focused = useIsFocused();
  const { unit } = useUnitSystem();

  const [memory, setMemory] = useScreenMemory('fourPointSaddle', {
    heightText: unit === 'metric' ? '100' : '4"',
    widthText: unit === 'metric' ? '250' : '10"',
    angle: DEFAULT_ANGLE,
  });
  const { heightText, widthText, angle } = memory;
  const [heightInches, setHeightInches] = useState<number | null>(null);
  const [widthInches, setWidthInches] = useState<number | null>(null);
  const [userTouched, setUserTouched] = useState<boolean>(
    () => Boolean(route.params?.backfill),
  );

  const { spec, setSpec } = useBenderSpec();
  const { specs: customSpecs, ready: customSpecsReady } = useCustomSpecs();
  const { activeProfile } = useBenderProfiles();
  const { access } = useProAccess();

  useEffect(() => {
    if (focused) {
      saveLastBendRoute('FourPointSaddle');
    }
  }, [focused]);

  const setHeightText = useCallback(
    (text: string) => {
      setUserTouched(true);
      setMemory((prev) => ({ ...prev, heightText: text }));
    },
    [setMemory],
  );
  const setWidthText = useCallback(
    (text: string) => {
      setUserTouched(true);
      setMemory((prev) => ({ ...prev, widthText: text }));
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

  const backfill = route.params?.backfill;
  const appliedBackfill = useRef<typeof backfill>(undefined);

  useEffect(() => {
    if (!focused || !backfill || !customSpecsReady || appliedBackfill.current === backfill) {
      return;
    }
    appliedBackfill.current = backfill;
    setUserTouched(true);
    noteReviewInteraction.reset();
    if (backfill.heightText !== undefined) {
      setMemory((prev) => ({ ...prev, heightText: backfill.heightText ?? prev.heightText }));
    }
    if (backfill.widthText !== undefined) {
      setMemory((prev) => ({ ...prev, widthText: backfill.widthText ?? prev.widthText }));
    }
    if (backfill.angle !== undefined) {
      setMemory((prev) => ({ ...prev, angle: backfill.angle ?? prev.angle }));
    }
    if (backfill.specKey) {
      const resolved = resolveSpecKey(backfill.specKey, customSpecs);
      if (resolved) setSpec(resolved);
    }
  }, [backfill, customSpecs, customSpecsReady, focused, setMemory, setSpec]);

  const result = useMemo(() => {
    if (heightInches === null || widthInches === null) return null;
    return calculateFourPointSaddle(heightInches, widthInches, angle, spec.centerlineRadius);
  }, [angle, heightInches, spec, widthInches]);

  const calibratedSpacing =
    result !== null ? applyCalibrationOffset(result.markSpacingInches, activeProfile) : null;

  const feasibility = useMemo(() => {
    if (!result || widthInches === null) return null;
    return fourPointSaddleFeasibility(result.markSpacingInches, widthInches, angle, spec, unit);
  }, [angle, result, spec, unit, widthInches]);

  const feasibilityByAngle = useMemo(() => {
    if (heightInches === null || widthInches === null) return undefined;
    const map: Partial<Record<OffsetAngle, FeasibilityStatus>> = {};
    for (const a of OFFSET_ANGLES) {
      const r = calculateFourPointSaddle(heightInches, widthInches, a, spec.centerlineRadius);
      if (r) {
        map[a] = fourPointSaddleFeasibility(r.markSpacingInches, widthInches, a, spec, unit).status;
      }
    }
    return map;
  }, [heightInches, widthInches, spec, unit]);

  const diagramInput = useMemo<DiagramInput | null>(() => {
    if (!result || heightInches === null || widthInches === null) return null;
    return {
      kind: 'saddle4',
      unit,
      datum: isHookDatum(spec) ? 'hook' : 'arrow',
      height: heightInches,
      thetaDeg: angle,
      legSpacingDisplay: calibratedSpacing ?? result.markSpacingInches,
      flatWidth: widthInches,
    };
  }, [result, heightInches, widthInches, angle, unit, spec, calibratedSpacing]);

  const warnings = useMemo(() => {
    if (!result || widthInches === null) return [];
    return fourPointSaddleWarnings(result.markSpacingInches, widthInches, angle, spec);
  }, [angle, result, spec, widthInches]);

  const historyEntry = useMemo<HistoryEntry | null>(() => {
    if (!userTouched || !result || heightInches === null || widthInches === null) return null;
    return {
      id: createHistoryId(),
      kind: 'fourPointSaddle',
      title: '4-Point Saddle',
      inputSummary: `${heightText.trim()} · ${widthText.trim()} · ${angle}°`,
      resultSummary: `Spacing ${formatLength(result.markSpacingInches, unit)} · span ${formatLength(result.spanInches, unit)}`,
      timestamp: Date.now(),
      params: { heightText, widthText, angle, specKey: specKey(spec), unit },
      signature: `four-point-saddle|${heightInches}|${widthInches}|${angle}|${specKey(spec)}|${unit}`,
    };
  }, [userTouched, angle, heightInches, heightText, result, spec, unit, widthInches, widthText]);

  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  const activeSignature = focused && userTouched ? historyEntry?.signature ?? null : null;
  useHistoryAutoSave(historyEntry, 800, focused && userTouched);
  const noteReviewInteraction = useReviewOnSuccessfulCalc(activeSignature, feasibility?.status);
  useWorkbenchTracking({
    route: 'FourPointSaddle',
    focused,
    specKeyValue: specKey(spec),
    activeSignature,
    onUserTouched: () => setUserTouched(true),
    onReviewInteraction: noteReviewInteraction,
  });
  useCalculatorAnalytics('saddle4', activeSignature, { unitSystem });
  useFirebaseCalculationCompleted('saddle4', activeSignature, { unitSystem, unitMode: unit });

  const spacingMeasurement =
    calibratedSpacing !== null ? formatMeasurement(calibratedSpacing, unit) : undefined;
  const spanMeasurement = result ? formatMeasurement(result.spanInches, unit) : undefined;
  const totalShrinkMeasurement =
    result && result.totalShrinkInches !== undefined
      ? formatMeasurement(result.totalShrinkInches, unit)
      : undefined;
  const copyText =
    result && calibratedSpacing !== null
      ? buildSaddleCopyText({
          angle,
          markSpacing: calibratedSpacing,
          span: result.spanInches,
          totalShrink: result.totalShrinkInches ?? null,
          unit,
        })
      : null;

  const telemetry = (
    <FieldTelemetryCard
      heroLabel={t('workbench.legSpacing')}
      heroValue={spacingMeasurement?.value}
      heroUnit={spacingMeasurement?.unit}
      heroSubvalue={
        calibratedSpacing !== null
          ? formatTotalInchesHint(calibratedSpacing, unit) ?? undefined
          : undefined
      }
      secondary={[
        {
          label: t('workbench.totalSpan'),
          value: spanMeasurement?.value,
          unit: spanMeasurement?.unit,
          accent: true,
        },
        {
          label: t('workbench.shrinkShort'),
          value: totalShrinkMeasurement?.value,
          unit: totalShrinkMeasurement?.unit,
          accent: false,
        },
      ]}
      feasibility={feasibility}
      isPro={access === 'unlocked'}
      unit={unit}
      onUnlockProFeasibility={() =>
        navigation.navigate('Paywall', {
          triggerSource: 'four_point_saddle_feasibility',
          intent: { kind: 'feasibility', screen: 'FourPointSaddle' },
        })
      }
      marksRow={
        result && widthInches !== null && calibratedSpacing !== null
          ? [
              { tag: 'LEG', value: formatLength(calibratedSpacing, unit) },
              { tag: 'TOP', value: formatLength(widthInches, unit), accent: true },
            ]
          : []
      }
      rulerInches={calibratedSpacing}
      copyText={copyText}
      toolName="saddle4"
      emptyHint={t('calc.enterValuesHint')}
    />
  );

  const diagram = diagramInput ? (
    <BendGuide
      input={diagramInput}
      height={200}
      toolName="saddle4"
      summary={
        feasibility?.status !== 'impossible' && result !== null
          ? t('saddle4.guideSummary', {
              datum: isHookDatum(spec) ? t('stub.datumHook') : t('stub.datumArrow'),
              angle,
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
        toolName="saddle4"
        onChangeText={(text) => {
          noteReviewInteraction();
          setHeightText(text);
        }}
        onParsedChange={setHeightInches}
        unit={unit}
        placeholder={unit === 'metric' ? t('placeholder.mm100') : t('placeholder.inch4')}
      />
      <FractionField
        label={t('calc.obstacleWidth')}
        value={widthText}
        toolName="saddle4"
        onChangeText={(text) => {
          noteReviewInteraction();
          setWidthText(text);
        }}
        onParsedChange={setWidthInches}
        unit={unit}
        placeholder={unit === 'metric' ? t('placeholder.mm250') : t('placeholder.inch10')}
      />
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
      activeRoute="FourPointSaddle"
      title={t('home.tool.saddle4.name')}
      telemetry={telemetry}
      warnings={warnings.length > 0 ? <WarningBar warnings={warnings} /> : undefined}
      diagram={diagram}
      controls={controls}
    />
  );
}

const styles = StyleSheet.create({
  controlCard: {
    padding: 11,
    gap: 9,
  },
});
