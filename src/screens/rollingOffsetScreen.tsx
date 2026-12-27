import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import {
  offsetFeasibility,
  type FeasibilityStatus,
} from '../calculators/feasibility/feasibility';
import {
  isHookDatum,
  resolveSpecKey,
  specKey,
} from '../calculators/geometry/benderSpecs';
import { calculateRollingOffset } from '../calculators/rollingOffset/rollingOffset';
import { offsetWarnings } from '../calculators/warnings/warnings';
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
import { useCustomSpecs } from '../lib/customSpecs';
import { useFirebaseCalculationCompleted } from '../lib/firebase';
import { createHistoryId, saveHistory, useHistoryAutoSave } from '../lib/history';
import type { HistoryEntry } from '../lib/historyStore';
import { useReviewOnSuccessfulCalc } from '../lib/inAppReview';
import { saveLastBendRoute } from '../lib/lastBendStore';
import { useWorkbenchTracking } from '../lib/useWorkbenchTracking';
import { applyCalibrationOffset } from '../lib/profile';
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

type Props = NativeStackScreenProps<CalcStackParamList, 'RollingOffset'>;

const DEFAULT_ANGLE: OffsetAngle = 30;
const ROLLING_LENGTH_KEYS = ['riseText', 'rollText'] as const;

function formatDeg(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export default function RollingOffsetScreen({ route, navigation }: Props) {
  const { t } = useI18n();
  const focused = useIsFocused();
  const { unit } = useUnitSystem();

  const [memory, setMemory] = useWorkbenchMemory(
    'rollingOffset',
    {
      riseText: unit === 'metric' ? '150' : '6"',
      rollText: unit === 'metric' ? '200' : '8"',
      angle: DEFAULT_ANGLE,
      inputUnit: unit as UnitSystem,
    },
    unit,
    ROLLING_LENGTH_KEYS,
  );
  const { riseText, rollText, angle } = memory;
  // 渲染时直接解析：换弯形、换单位的那一帧就是最终数值，不会先显示旧值再跳一下。
  const riseInches = useMemo(() => parseFieldValue(riseText, unit), [riseText, unit]);
  const rollInches = useMemo(() => parseFieldValue(rollText, unit), [rollText, unit]);
  const [rollOpenToken, setRollOpenToken] = useState(0);
  const [userTouched, setUserTouched] = useState<boolean>(
    () => Boolean(route.params?.backfill),
  );

  const { spec, setSpec } = useBenderSpec();
  const { specs: customSpecs, ready: customSpecsReady } = useCustomSpecs();
  const { activeProfile } = useBenderProfiles();
  const { access } = useProAccess();

  useEffect(() => {
    if (focused) {
      saveLastBendRoute('RollingOffset');
    }
  }, [focused]);

  const setRiseText = useCallback(
    (text: string) => {
      setUserTouched(true);
      setMemory((prev) => ({ ...prev, riseText: text }));
    },
    [setMemory],
  );
  const setRollText = useCallback(
    (text: string) => {
      setUserTouched(true);
      setMemory((prev) => ({ ...prev, rollText: text }));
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
      ...(backfill.riseText !== undefined ? { riseText: backfill.riseText ?? prev.riseText } : {}),
      ...(backfill.rollText !== undefined ? { rollText: backfill.rollText ?? prev.rollText } : {}),
      ...(backfill.angle !== undefined ? { angle: backfill.angle ?? prev.angle } : {}),
    }));
    if (backfill.specKey) {
      const resolved = resolveSpecKey(backfill.specKey, customSpecs);
      if (resolved) setSpec(resolved);
    }
  }, [backfill, customSpecs, customSpecsReady, focused, setMemory, setSpec, unit]);

  const result = useMemo(() => {
    if (riseInches === null || rollInches === null) return null;
    return calculateRollingOffset(riseInches, rollInches, angle, spec.centerlineRadius);
  }, [angle, riseInches, rollInches, spec]);

  const calibratedSpacing =
    result !== null ? applyCalibrationOffset(result.spacingDisplay, activeProfile) : null;

  const feasibility = useMemo(() => {
    if (!result) return null;
    return offsetFeasibility(result.geometry.vertexSpacing, angle, spec, unit);
  }, [angle, result, spec, unit]);

  const feasibilityByAngle = useMemo(() => {
    if (riseInches === null || rollInches === null) return undefined;
    const map: Partial<Record<OffsetAngle, FeasibilityStatus>> = {};
    for (const a of OFFSET_ANGLES) {
      const r = calculateRollingOffset(riseInches, rollInches, a, spec.centerlineRadius);
      if (r) {
        map[a] = offsetFeasibility(r.geometry.vertexSpacing, a, spec, unit).status;
      }
    }
    return map;
  }, [riseInches, rollInches, spec, unit]);

  const diagramInput = useMemo<DiagramInput | null>(() => {
    if (!result || riseInches === null || rollInches === null) return null;
    return {
      kind: 'rolling',
      unit,
      datum: isHookDatum(spec) ? 'hook' : 'arrow',
      rise: riseInches,
      roll: rollInches,
      trueOffset: result.trueOffset,
      rollAngleDeg: result.rollAngleDeg,
      thetaDeg: angle,
      spacingDisplay: calibratedSpacing ?? result.spacingDisplay,
      shrinkDisplay: result.shrinkDisplay,
    };
  }, [result, riseInches, rollInches, angle, unit, spec, calibratedSpacing]);

  const warnings = useMemo(() => {
    if (!result) return [];
    return offsetWarnings(result.geometry.vertexSpacing, angle, spec);
  }, [angle, result, spec]);

  const historyEntry = useMemo<HistoryEntry | null>(() => {
    if (!userTouched || !result || calibratedSpacing === null || riseInches === null || rollInches === null) return null;
    const calTag =
      Math.abs(activeProfile.calibrationOffset) > 1e-6
        ? `|cal:${activeProfile.calibrationOffset}`
        : '';
    return {
      id: createHistoryId(),
      kind: 'rollingOffset',
      title: 'Rolling Offset',
      inputSummary: `rise ${riseText.trim()} · roll ${rollText.trim()} · ${angle}°`,
      resultSummary: `Spacing ${formatLength(calibratedSpacing, unit)} · rotation ${formatDeg(result.rollAngleDeg)}°`,
      timestamp: Date.now(),
      params: { riseText, rollText, angle, specKey: specKey(spec), unit },
      signature: `rollingOffset|${riseInches}|${rollInches}|${angle}|${specKey(spec)}|${unit}${calTag}`,
    };
  }, [activeProfile.calibrationOffset, angle, calibratedSpacing, riseInches, riseText, result, rollInches, rollText, spec, unit, userTouched]);

  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  const activeSignature = focused && userTouched ? historyEntry?.signature ?? null : null;
  useHistoryAutoSave(historyEntry, undefined, focused && userTouched);
  const noteReviewInteraction = useReviewOnSuccessfulCalc(activeSignature, feasibility?.status);
  useWorkbenchTracking({
    route: 'RollingOffset',
    focused,
    specKeyValue: specKey(spec),
    activeSignature,
    onUserTouched: () => setUserTouched(true),
    onReviewInteraction: noteReviewInteraction,
  });
  useCalculatorAnalytics('rolling', activeSignature, { unitSystem });
  useFirebaseCalculationCompleted('rolling', activeSignature, { unitSystem, unitMode: unit, conduitSize: conduitSizeForSpec(spec) });

  const spacingMeasurement =
    calibratedSpacing !== null ? formatMeasurement(calibratedSpacing, unit) : undefined;
  const trueOffsetMeasurement = result ? formatMeasurement(result.trueOffset, unit) : undefined;
  const copyText =
    result && calibratedSpacing !== null
      ? `Rolling Offset ${angle}°: Spacing ${formatLength(calibratedSpacing, unit)}, True offset ${formatLength(result.trueOffset, unit)}, Rotation ${formatDeg(result.rollAngleDeg)}°, Shrink ${formatLength(result.shrinkDisplay, unit)}`
      : null;

  const telemetry = (
    <FieldTelemetryCard
      heroLabel={t('workbench.betweenBends')}
      heroValue={spacingMeasurement?.value}
      heroUnit={spacingMeasurement?.unit}
      heroSubvalue={
        calibratedSpacing !== null
          ? formatTotalInchesHint(calibratedSpacing, unit) ?? undefined
          : undefined
      }
      secondary={[
        {
          label: t('workbench.trueOffset'),
          value: trueOffsetMeasurement?.value,
          unit: trueOffsetMeasurement?.unit,
          accent: true,
        },
        {
          label: t('workbench.rotation'),
          value: result ? formatDeg(result.rollAngleDeg) : undefined,
          unit: result ? '°' : undefined,
          accent: false,
        },
      ]}
      feasibility={feasibility}
      isPro={access === 'unlocked'}
      unit={unit}
      onUnlockProFeasibility={() =>
        navigation.navigate('Paywall', {
          triggerSource: 'rolling_offset_feasibility',
          intent: { kind: 'feasibility', screen: 'RollingOffset' },
        })
      }
      marksRow={
        result
          ? [{ tag: t('workbench.shrinkShort'), value: formatLength(result.shrinkDisplay, unit) }]
          : []
      }
      rulerInches={calibratedSpacing}
      copyText={copyText}
      onSaveHistory={historyEntry ? () => { void saveHistory(historyEntry, 'manual'); } : null}
      toolName="rolling"
      emptyHint={t('calc.enterValuesHint')}
    />
  );

  const diagram = diagramInput ? (
    <BendGuide
      input={diagramInput}
      height={200}
      toolName="rolling"
      summary={
        feasibility?.status !== 'impossible' && result !== null && calibratedSpacing !== null
          ? t('rolling.guideSummary', {
              distance: formatLength(calibratedSpacing, unit),
              trueOffset: formatLength(result.trueOffset, unit),
              datum: isHookDatum(spec) ? t('stub.datumHook') : t('stub.datumArrow'),
              angle,
              rotation: formatDeg(result.rollAngleDeg),
            })
          : undefined
      }
    />
  ) : null;

  const controls = (
    <Card style={styles.controlCard}>
      <FractionField
        label={t('rolling.riseShort')}
        value={riseText}
        toolName="rolling"
        disableUnitSanitize
        onNext={() => setRollOpenToken((n) => n + 1)}
        onChangeText={(text) => {
          noteReviewInteraction();
          setRiseText(text);
        }}
        unit={unit}
        placeholder={unit === 'metric' ? t('placeholder.mm150') : t('placeholder.inch6')}
      />
      <FractionField
        label={t('rolling.rollShort')}
        value={rollText}
        toolName="rolling"
        disableUnitSanitize
        openRequestToken={rollOpenToken}
        onChangeText={(text) => {
          noteReviewInteraction();
          setRollText(text);
        }}
        unit={unit}
        placeholder={unit === 'metric' ? t('placeholder.mm200') : t('placeholder.inch8')}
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
      activeRoute="RollingOffset"
      title={t('home.tool.rollingOffset.name')}
      telemetry={telemetry}
      warnings={warnings.length > 0 ? <WarningBar warnings={warnings} /> : undefined}
      diagram={diagram}
      controls={controls}
      extra={activeSignature ? <PostCalcCtaCard pageSlug="RollingOffset" /> : undefined}
    />
  );
}

const styles = StyleSheet.create({
  controlCard: {
    padding: 11,
    gap: 9,
  },
});
