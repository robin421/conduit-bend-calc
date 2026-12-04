import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { isHookDatum, resolveSpecKey, specKey } from '../calculators/geometry/benderSpecs';
import { calculateRollingOffset } from '../calculators/rollingOffset/rollingOffset';
import { offsetWarnings } from '../calculators/warnings/warnings';
import BenderRow from '../components/benderRow';
import BenderStatusBanner from '../components/benderStatusBanner';
import BigButton from '../components/bigButton';
import Card from '../components/card';
import ConduitTypeToggle from '../components/conduitTypeToggle';
import BendGuide from '../components/bendGuide';
import type { DiagramInput } from '../calculators/diagrams/diagrams.ts';
import ExpectedActualFeedback from '../components/expectedActualFeedback';
import FeasibilityPanel from '../components/feasibilityPanel';
import ImperialInput from '../components/imperialInput';
import ResultGroup from '../components/resultGroup';
import WarningBar from '../components/warningBar';
import WebCalcShell from '../components/webCalcShell';
import { OffsetAngle, OFFSET_ANGLES } from '../constants';
import { offsetFeasibility } from '../calculators/feasibility/feasibility';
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
import { createHistoryId, useHistoryAutoSave } from '../lib/history';
import { trackEvent, useCalculatorAnalytics } from '../lib/analytics';
import { useFirebaseCalculationCompleted } from '../lib/firebase';
import { useReviewOnSuccessfulCalc } from '../lib/inAppReview';
import { useScreenMemory } from '../lib/screenMemory';
import { useUnitSystem } from '../lib/unitStore';
import { formatLength, formatMeasurement, formatTotalInchesHint } from '../lib/units';
import type { HistoryEntry } from '../lib/historyStore';
import type { CalcStackParamList } from '../navigation/calcStack';
import { useTheme } from '../theme';

type Props = NativeStackScreenProps<CalcStackParamList, 'RollingOffset'>;

const DEFAULT_ANGLE: OffsetAngle = 30;

function formatDeg(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export default function RollingOffsetScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const { t } = useI18n();
  const focused = useIsFocused();
  const { unit } = useUnitSystem();
  const [memory, setMemory] = useScreenMemory('rollingOffset', {
    riseText: '',
    rollText: '',
    angle: DEFAULT_ANGLE,
  });
  const { riseText, rollText, angle } = memory;
  const [riseInches, setRiseInches] = useState<number | null>(null);
  const [rollInches, setRollInches] = useState<number | null>(null);
  const { spec, setSpec, loaded: specLoaded } = useBenderSpec();
  const { specs: customSpecs, ready: customSpecsReady } = useCustomSpecs();
  const { activeProfile } = useBenderProfiles();
  const { access } = useProAccess();

  /** 材质跟随已保存的弯管器，约束本屏规格选择。 */
  const [conduitType, setConduitType] = useState<ConduitType>(() => matchesConduitType(spec.conduit, 'Rigid') ? 'Rigid' : 'EMT');
  const materialInitialized = useRef(false);

  const setRiseText = useCallback(
    (text: string) => setMemory((prev) => ({ ...prev, riseText: text })),
    [setMemory],
  );
  const setRollText = useCallback(
    (text: string) => setMemory((prev) => ({ ...prev, rollText: text })),
    [setMemory],
  );
  const setAngle = useCallback(
    (value: OffsetAngle) => setMemory((prev) => ({ ...prev, angle: value })),
    [setMemory],
  );

  const backfill = route.params?.backfill;
  const appliedBackfill = useRef<typeof backfill>(undefined);

  // 材质与当前全局规格不一致时，自动切到该材质的第一个预设规格。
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
    if (backfill.riseText !== undefined) {
      setRiseText(backfill.riseText);
    }
    if (backfill.rollText !== undefined) {
      setRollText(backfill.rollText);
    }
    if (backfill.angle !== undefined) {
      setAngle(backfill.angle);
    }
    if (backfill.specKey) {
      const resolved = resolveSpecKey(backfill.specKey, customSpecs);
      if (resolved) {
        setConduitType(matchesConduitType(resolved.conduit, 'Rigid') ? 'Rigid' : 'EMT');
        setSpec(resolved);
      }
    }
  }, [backfill, customSpecs, customSpecsReady, focused]);

  const result = useMemo(() => {
    if (riseInches === null || rollInches === null) {
      return null;
    }
    return calculateRollingOffset(
      riseInches,
      rollInches,
      angle,
      spec.centerlineRadius,
    );
  }, [angle, riseInches, rollInches, spec]);

  const diagramInput = useMemo<DiagramInput | null>(() => {
    if (!result || riseInches === null || rollInches === null) {
      return null;
    }
    return {
      kind: 'rolling',
      unit,
      rise: riseInches,
      roll: rollInches,
      trueOffset: result.trueOffset,
      rollAngleDeg: result.rollAngleDeg,
      thetaDeg: angle,
      spacingDisplay: result.spacingDisplay,
      shrinkDisplay: result.shrinkDisplay,
    };
  }, [result, riseInches, rollInches, angle, unit]);

  const warnings = useMemo(() => {
    if (!result) {
      return [];
    }
    return offsetWarnings(result.geometry.vertexSpacing, angle, spec);
  }, [angle, result, spec]);

  const feasibility = useMemo(() => {
    if (!result) {
      return null;
    }
    return offsetFeasibility(result.geometry.vertexSpacing, angle, spec, unit);
  }, [angle, result, spec, unit]);

  const historyEntry = useMemo<HistoryEntry | null>(() => {
    if (!result || riseInches === null || rollInches === null) {
      return null;
    }
    return {
      id: createHistoryId(),
      kind: 'rollingOffset',
      title: 'Rolling Offset',
      inputSummary: `rise ${riseText.trim()} · roll ${rollText.trim()} · ${angle}°`,
      resultSummary: `Spacing ${formatLength(result.spacingDisplay, unit)} · rotation ${formatDeg(result.rollAngleDeg)}°`,
      timestamp: Date.now(),
      params: { riseText, rollText, angle, specKey: specKey(spec), unit },
      signature: `rollingOffset|${riseInches}|${rollInches}|${angle}|${specKey(spec)}|${unit}`,
    };
  }, [angle, riseInches, riseText, result, rollInches, rollText, spec, unit]);

  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  const activeSignature = focused ? historyEntry?.signature ?? null : null;
  useHistoryAutoSave(historyEntry, 800, focused);
  const noteReviewInteraction = useReviewOnSuccessfulCalc(activeSignature, feasibility?.status);
  useCalculatorAnalytics('rolling', activeSignature, { unitSystem });
  useFirebaseCalculationCompleted('rolling', activeSignature, { unitSystem, unitMode: unit });

  const handleClear = useCallback(() => {
    setMemory({ riseText: '', rollText: '', angle: DEFAULT_ANGLE });
    setRiseInches(null);
    setRollInches(null);
  }, [setMemory]);

  const hint = result ? undefined : t('calc.enterValuesHint');

  const calibratedSpacing =
    result !== null ? applyCalibrationOffset(result.spacingDisplay, activeProfile) : null;
  const spacingMeasurement =
    calibratedSpacing !== null ? formatMeasurement(calibratedSpacing, unit) : undefined;
  const trueOffsetMeasurement = result ? formatMeasurement(result.trueOffset, unit) : undefined;
  const shrinkMeasurement = result ? formatMeasurement(result.shrinkDisplay, unit) : undefined;

  const leftColumn = (
    <Card style={{ padding: theme.spacing.sm }}>
      <BenderRow
        spec={spec}
        onPress={() =>
          navigation.navigate('Bender', { conduitTypeFilter: conduitType })
        }
      />
      <View style={{ marginTop: theme.spacing.sm }}>
        <ConduitTypeToggle
          value={conduitType}
          onChange={(next) => { noteReviewInteraction(); handleConduitTypeChange(next); }}
        />
      </View>
      <View style={{ marginTop: theme.spacing.sm }}>
        <ImperialInput
          label={t('rolling.riseShort')}
          value={riseText}
          onChangeText={(text) => { noteReviewInteraction(); setRiseText(text); }}
          onParsedChange={setRiseInches}
          unit={unit}
          placeholder={unit === 'metric' ? t('placeholder.mm150') : t('placeholder.inch6')}
        />
        <View style={{ marginTop: theme.spacing.sm }}>
          <ImperialInput
            label={t('rolling.rollShort')}
            value={rollText}
            onChangeText={(text) => { noteReviewInteraction(); setRollText(text); }}
            onParsedChange={setRollInches}
            unit={unit}
            placeholder={unit === 'metric' ? t('placeholder.mm200') : t('placeholder.inch8')}
          />
        </View>
      </View>

      <Text
        style={{
          color: theme.colors.textSecondary,
          fontSize: theme.fontSize.secondary,
          marginTop: theme.spacing.sm,
          marginBottom: theme.spacing.sm,
        }}
      >
        {t('calc.bendAngle')}
      </Text>
      <View style={styles.angleRow}>
        {OFFSET_ANGLES.map((value) => (
          <BigButton
            key={value}
            title={`${value}°`}
            variant="option"
            size="selection"
            selected={angle === value}
            onPress={() => { noteReviewInteraction(); setAngle(value); }}
            style={styles.angleButton}
          />
        ))}
      </View>
    </Card>
  );

  const rightColumn = (
    <>
      <ResultGroup
        hero={{
          label: t('rolling.markSpacing'),
          value: spacingMeasurement?.value,
          unit: spacingMeasurement?.unit,
          subvalue: calibratedSpacing !== null ? formatTotalInchesHint(calibratedSpacing, unit) ?? undefined : undefined,
        }}
        rows={
          result
            ? [
                {
                  label: t('rolling.trueOffsetShort'),
                  value: trueOffsetMeasurement?.value,
                  unit: trueOffsetMeasurement?.unit,
                  subvalue: formatTotalInchesHint(result.trueOffset, unit) ?? undefined,
                },
                {
                  label: t('rolling.benderRotationShort'),
                  value: formatDeg(result.rollAngleDeg),
                  unit: '°',
                },
                {
                  label: t('shrink.shrink'),
                  value: shrinkMeasurement?.value,
                  unit: shrinkMeasurement?.unit,
                },
              ]
            : []
        }
        hint={hint}
      />

      <WarningBar warnings={warnings} />

      <FeasibilityPanel
        result={feasibility}
        isPro={access === 'unlocked'}
        unit={unit}
        onCheckFeasibility={() =>
          navigation.navigate('Paywall', { triggerSource: 'rolling_offset_feasibility', intent: { kind: 'feasibility', screen: 'RollingOffset' } })
        }
      />

      {diagramInput ? (
        <BendGuide
          input={diagramInput}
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
      ) : null}

      {result ? (
        <Card style={{ gap: theme.spacing.md }}>
          <Text
            style={{
              color: theme.colors.textSecondary,
              fontSize: theme.fontSize.secondary,
            }}
          >
            {t('calc.markLayout')}
          </Text>
          {result.marks.map((mark) => (
            <View key={mark.id} style={styles.markRow}>
              <Text
                style={{
                  color: theme.colors.textPrimary,
                  fontSize: theme.fontSize.body,
                  fontWeight: theme.fontWeight.semibold,
                }}
              >
                {t('calc.markNumber', { n: mark.id })}
              </Text>
              <Text
                style={{
                  color: theme.colors.primaryText,
                  fontSize: theme.fontSize.body,
                  fontWeight: theme.fontWeight.semibold,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {mark.id === 1 ? t('calc.start') : `+${formatLength(mark.fromStartInches, unit)}`}
              </Text>
            </View>
          ))}
          <Text
            style={{
              color: theme.colors.textSecondary,
              fontSize: theme.fontSize.secondary,
            }}
          >
            {t('rolling.layoutNote')}
          </Text>
        </Card>
      ) : null}

      <BenderStatusBanner
        profile={activeProfile}
        isPro={access === 'unlocked'}
        showCalibrateCta={result !== null}
        onCalibrate={() => {
          trackEvent('calibration_cta_click', { source: 'rolling_offset_result' });
          navigation.navigate('GuidedCalibration', { entrySource: 'rolling_offset_calibration' });
        }}
      />
      <ExpectedActualFeedback
        profile={activeProfile}
        expectedInches={calibratedSpacing}
        label={t('rolling.markSpacing')}
        unit={unit}
      />

      <BigButton title={t('common.clear')} variant="secondary" onPress={handleClear} />
    </>
  );

  return <WebCalcShell title={t('home.tool.rollingOffset.name')} left={leftColumn} right={rightColumn} />;
}

const styles = StyleSheet.create({
  angleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  angleButton: {
    flexBasis: '30%',
    flexGrow: 1,
    minHeight: 64,
  },
  markRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
