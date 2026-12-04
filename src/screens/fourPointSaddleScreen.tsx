import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { calculateFourPointSaddle } from '../calculators/saddle/saddle';
import {
  fourPointSaddleWarnings,
} from '../calculators/warnings/warnings';
import { isHookDatum, resolveSpecKey, specKey } from '../calculators/geometry/benderSpecs';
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
import QuickUnitToggle from '../components/quickUnitToggle';
import ResultActions from '../components/resultActions';
import ResultGroup from '../components/resultGroup';
import WarningBar from '../components/warningBar';
import WebCalcShell from '../components/webCalcShell';
import { OffsetAngle, OFFSET_ANGLES } from '../constants';
import { fourPointSaddleFeasibility } from '../calculators/feasibility/feasibility';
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
import { buildSaddleCopyText } from '../lib/copyResult';
import { useScreenMemory } from '../lib/screenMemory';
import { useUnitSystem } from '../lib/unitStore';
import { formatLength, formatMeasurement, formatTotalInchesHint, type UnitSystem } from '../lib/units';
import type { HistoryEntry } from '../lib/historyStore';
import type { CalcStackParamList } from '../navigation/calcStack';
import { useTheme } from '../theme';

type Props = NativeStackScreenProps<CalcStackParamList, 'FourPointSaddle'>;

const DEFAULT_ANGLE: OffsetAngle = 30;

function formatFromCenter(value: number, unit: UnitSystem, centerLabel: string): string {
  if (value === 0) {
    return centerLabel;
  }
  const abs = formatLength(Math.abs(value), unit);
  return value < 0 ? `${centerLabel} −${abs}` : `${centerLabel} +${abs}`;
}

export default function FourPointSaddleScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const { t } = useI18n();
  const focused = useIsFocused();
  const { unit } = useUnitSystem();
  const [memory, setMemory] = useScreenMemory('fourPointSaddle', {
    heightText: '',
    widthText: '',
    angle: DEFAULT_ANGLE,
  });
  const { heightText, widthText, angle } = memory;
  const [heightInches, setHeightInches] = useState<number | null>(null);
  const [widthInches, setWidthInches] = useState<number | null>(null);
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
  const setWidthText = useCallback(
    (text: string) => setMemory((prev) => ({ ...prev, widthText: text })),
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
    if (backfill.heightText !== undefined) {
      setHeightText(backfill.heightText);
    }
    if (backfill.widthText !== undefined) {
      setWidthText(backfill.widthText);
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
    if (heightInches === null || widthInches === null) {
      return null;
    }
    return calculateFourPointSaddle(
      heightInches,
      widthInches,
      angle,
      spec.centerlineRadius,
    );
  }, [angle, heightInches, spec, widthInches]);

  const diagramInput = useMemo<DiagramInput | null>(() => {
    if (!result || heightInches === null || widthInches === null) {
      return null;
    }
    return {
      kind: 'saddle4',
      unit,
      height: heightInches,
      thetaDeg: angle,
      legSpacingDisplay: result.markSpacingInches,
      flatWidth: widthInches,
    };
  }, [result, heightInches, widthInches, angle, unit]);

  const warnings = useMemo(() => {
    if (!result || widthInches === null) {
      return [];
    }
    return fourPointSaddleWarnings(
      result.markSpacingInches,
      widthInches,
      angle,
      spec,
    );
  }, [angle, result, spec, widthInches]);

  const feasibility = useMemo(() => {
    if (!result || widthInches === null) {
      return null;
    }
    return fourPointSaddleFeasibility(
      result.markSpacingInches,
      widthInches,
      angle,
      spec,
      unit,
    );
  }, [angle, result, spec, unit, widthInches]);

  const historyEntry = useMemo<HistoryEntry | null>(() => {
    if (!result || heightInches === null || widthInches === null) {
      return null;
    }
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
  }, [angle, heightInches, heightText, result, spec, unit, widthInches, widthText]);

  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  const activeSignature = focused ? historyEntry?.signature ?? null : null;
  useHistoryAutoSave(historyEntry, 800, focused);
  const noteReviewInteraction = useReviewOnSuccessfulCalc(activeSignature, feasibility?.status);
  useCalculatorAnalytics('saddle4', activeSignature, { unitSystem });
  useFirebaseCalculationCompleted('saddle4', activeSignature, { unitSystem, unitMode: unit });

  const handleClear = useCallback(() => {
    setMemory({ heightText: '', widthText: '', angle: DEFAULT_ANGLE });
    setHeightInches(null);
    setWidthInches(null);
  }, [setMemory]);

  const hint = result ? undefined : t('calc.enterValuesHint');

  const calibratedSpacing =
    result !== null ? applyCalibrationOffset(result.markSpacingInches, activeProfile) : null;
  const spacingMeasurement =
    calibratedSpacing !== null ? formatMeasurement(calibratedSpacing, unit) : undefined;
  const spanMeasurement = result ? formatMeasurement(result.spanInches, unit) : undefined;
  const totalShrinkMeasurement =
    result && result.totalShrinkInches !== undefined ? formatMeasurement(result.totalShrinkInches, unit) : undefined;
  const copyText = result && calibratedSpacing !== null
    ? buildSaddleCopyText({
        angle,
        markSpacing: calibratedSpacing,
        span: result.spanInches,
        totalShrink: result.totalShrinkInches ?? null,
        unit,
      })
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
        <ImperialInput
          label={t('calc.obstacleHeight')}
          value={heightText}
          onChangeText={(text) => { noteReviewInteraction(); setHeightText(text); }}
          onParsedChange={setHeightInches}
          unit={unit}
          placeholder={unit === 'metric' ? t('placeholder.mm150') : t('placeholder.inch6')}
        />

        <ImperialInput
          label={t('calc.obstacleWidth')}
          value={widthText}
          onChangeText={(text) => { noteReviewInteraction(); setWidthText(text); }}
          onParsedChange={setWidthInches}
          unit={unit}
          placeholder={unit === 'metric' ? t('placeholder.mm100') : t('placeholder.inch4')}
          style={{ marginTop: theme.spacing.sm }}
        />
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
          label: t('saddle4.bendSpacing'),
          value: spacingMeasurement?.value,
          unit: spacingMeasurement?.unit,
          subvalue: calibratedSpacing !== null ? formatTotalInchesHint(calibratedSpacing, unit) ?? undefined : undefined,
        }}
        rows={[
          {
            label: t('saddle4.totalSpan'),
            value: spanMeasurement?.value,
            unit: spanMeasurement?.unit,
            subvalue: result ? formatTotalInchesHint(result.spanInches, unit) ?? undefined : undefined,
          },
          { label: t('saddle4.totalShrink'), value: totalShrinkMeasurement?.value, unit: totalShrinkMeasurement?.unit },
          { label: t('table.multiplier'), value: result ? `× ${result.multiplier.toFixed(1)}` : undefined },
        ]}
        hint={hint}
      />

      <WarningBar warnings={warnings} />

      <FeasibilityPanel
        result={feasibility}
        isPro={access === 'unlocked'}
        unit={unit}
        onCheckFeasibility={() =>
          navigation.navigate('Paywall', { triggerSource: 'four_point_saddle_feasibility', intent: { kind: 'feasibility', screen: 'FourPointSaddle' } })
        }
      />

      {diagramInput ? (
        <BendGuide
          input={diagramInput}
          summary={
            feasibility?.status !== 'impossible' && result !== null
              ? t('saddle4.guideSummary', {
                  datum: isHookDatum(spec) ? t('stub.datumHook') : t('stub.datumArrow'),
                  angle,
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
            {t('calc.markLayoutSpan', { span: formatLength(result.spanInches, unit) })}
          </Text>
          {result.marks.map((mark) => {
            const instructionKey =
              mark.id === 1
                ? 'saddle4.mark1Instruction'
                : mark.id === 2
                  ? 'saddle4.mark2Instruction'
                  : mark.id === 3
                    ? 'saddle4.mark3Instruction'
                    : 'saddle4.mark4Instruction';
            return (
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
                  {formatFromCenter(mark.fromCenterInches, unit, t('calc.center'))}
                </Text>
                <Text
                  style={{
                    color: theme.colors.textSecondary,
                    fontSize: theme.fontSize.secondary,
                    marginTop: theme.spacing.xs,
                  }}
                >
                  {t(instructionKey)}
                </Text>
              </View>
            );
          })}
          <Text
            style={{
              color: theme.colors.textSecondary,
              fontSize: theme.fontSize.secondary,
              marginTop: theme.spacing.sm,
            }}
          >
            {t('saddle4.clearanceNote', { clearance: formatLength(2, unit) })}
          </Text>
          {result.totalShrinkInches !== undefined ? (
            <Text
              style={{
                color: theme.colors.textSecondary,
                fontSize: theme.fontSize.secondary,
              }}
            >
              {t('saddle4.fixedPointNote', {
                shrink: formatLength(result.totalShrinkInches, unit),
              })}
            </Text>
          ) : null}
        </Card>
      ) : null}

      <BenderStatusBanner
        profile={activeProfile}
        isPro={access === 'unlocked'}
        showCalibrateCta={result !== null}
        onCalibrate={() => {
          trackEvent('calibration_cta_click', { source: 'four_point_saddle_result' });
          navigation.navigate('GuidedCalibration', { entrySource: 'four_point_saddle_calibration' });
        }}
      />
      <ExpectedActualFeedback
        profile={activeProfile}
        expectedInches={calibratedSpacing}
        label={t('calc.bendSpacing')}
        unit={unit}
      />

      <ResultActions copyText={copyText} toolName="saddle4" onClear={handleClear} />
    </>
  );

  return <WebCalcShell title={t('home.tool.saddle4.name')} left={leftColumn} right={rightColumn} />;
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
    width: '100%',
  },
});
