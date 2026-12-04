import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { calculateOffset, calculateOffsetMarks } from '../calculators/offset/offset';
import { offsetWarnings } from '../calculators/warnings/warnings';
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
import { useI18n } from '../i18n';
import { offsetFeasibility } from '../calculators/feasibility/feasibility';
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
import { useHistoryAutoSave, createHistoryId } from '../lib/history';
import { trackEvent, useCalculatorAnalytics } from '../lib/analytics';
import { useFirebaseCalculationCompleted } from '../lib/firebase';
import { useReviewOnSuccessfulCalc } from '../lib/inAppReview';
import { buildOffsetCopyText } from '../lib/copyResult';
import { useScreenMemory } from '../lib/screenMemory';
import { useUnitSystem } from '../lib/unitStore';
import { formatLength, formatMeasurement, formatTotalInchesHint } from '../lib/units';
import type { HistoryEntry } from '../lib/historyStore';
import type { CalcStackParamList } from '../navigation/calcStack';
import { useTheme } from '../theme';

type Props = NativeStackScreenProps<CalcStackParamList, 'Offset'>;

const DEFAULT_ANGLE: OffsetAngle = 30;

export default function OffsetScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const { t } = useI18n();
  const focused = useIsFocused();
  const { unit } = useUnitSystem();
  const [memory, setMemory] = useScreenMemory('offset', {
    heightText: '',
    angle: DEFAULT_ANGLE,
    obstacleDistanceText: '',
  });
  const { heightText, angle, obstacleDistanceText } = memory;
  const [heightInches, setHeightInches] = useState<number | null>(null);
  const [obstacleInches, setObstacleInches] = useState<number | null>(null);
  const [obstacleOpen, setObstacleOpen] = useState<boolean>(
    () => Boolean(route.params?.backfill?.obstacleDistanceText?.trim()),
  );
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
  const setAngle = useCallback(
    (value: OffsetAngle) => setMemory((prev) => ({ ...prev, angle: value })),
    [setMemory],
  );
  const setObstacleDistanceText = useCallback(
    (text: string) => setMemory((prev) => ({ ...prev, obstacleDistanceText: text })),
    [setMemory],
  );

  // 从异步输入记忆恢复障碍距离时自动展开该输入框，避免隐藏值影响计算。
  useEffect(() => {
    if (obstacleDistanceText.trim() !== '') {
      setObstacleOpen(true);
    }
  }, [obstacleDistanceText]);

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
    if (backfill.angle !== undefined) {
      setAngle(backfill.angle);
    }
    if (backfill.obstacleDistanceText !== undefined) {
      setObstacleDistanceText(backfill.obstacleDistanceText);
      setObstacleOpen(backfill.obstacleDistanceText.trim() !== '');
    } else {
      setObstacleDistanceText('');
      setObstacleInches(null);
      setObstacleOpen(false);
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
    if (heightInches === null) {
      return null;
    }
    return calculateOffset(heightInches, angle, spec.centerlineRadius);
  }, [angle, heightInches, spec]);

  const calibratedDistance = result
    ? applyCalibrationOffset(result.distanceBetweenBends, activeProfile)
    : null;

  const tapeMarks = useMemo(() => {
    if (!result || calibratedDistance === null || !obstacleOpen || obstacleInches === null) {
      return null;
    }
    return calculateOffsetMarks(obstacleInches, calibratedDistance, result.shrink);
  }, [calibratedDistance, obstacleInches, obstacleOpen, result]);

  const diagramInput = useMemo<DiagramInput | null>(() => {
    if (!result || heightInches === null) {
      return null;
    }
    return {
      kind: 'offset',
      unit,
      height: heightInches,
      thetaDeg: angle,
      spacingDisplay: calibratedDistance ?? result.distanceBetweenBends,
      shrinkDisplay: result.shrink,
      mark1Inches: tapeMarks && !tapeMarks.insufficientRun ? tapeMarks.markNearEnd : undefined,
      mark2Inches: tapeMarks && !tapeMarks.insufficientRun ? tapeMarks.markAtObstacle : undefined,
    };
  }, [result, heightInches, angle, unit, calibratedDistance, tapeMarks]);

  const warnings = useMemo(() => {
    if (!result) {
      return [];
    }
    const baseWarnings = offsetWarnings(result.geometry.vertexSpacing, angle, spec);
    if (tapeMarks?.insufficientRun && obstacleInches !== null && calibratedDistance !== null) {
      return [
        {
          level: 'error' as const,
          message: t('offset.insufficientRun', {
            distance: formatLength(obstacleInches, unit),
            spacing: formatLength(calibratedDistance, unit),
          }),
        },
        ...baseWarnings,
      ];
    }
    return baseWarnings;
  }, [angle, calibratedDistance, obstacleInches, result, spec, t, tapeMarks, unit]);

  const feasibility = useMemo(() => {
    if (!result) {
      return null;
    }
    return offsetFeasibility(result.geometry.vertexSpacing, angle, spec, unit);
  }, [angle, result, spec, unit]);

  const historyEntry = useMemo<HistoryEntry | null>(() => {
    if (!result || heightInches === null) {
      return null;
    }
    const obsTrim = obstacleOpen ? obstacleDistanceText.trim() : '';
    const hasValidMarks = tapeMarks && !tapeMarks.insufficientRun;
    return {
      id: createHistoryId(),
      kind: 'offset',
      title: 'Offset Bend',
      inputSummary: obsTrim
        ? `${heightText.trim()} · ${angle}° · @ ${obsTrim}`
        : `${heightText.trim()} · ${angle}°`,
      resultSummary: hasValidMarks
        ? `M1 ${formatLength(tapeMarks.markNearEnd, unit)} · M2 ${formatLength(tapeMarks.markAtObstacle, unit)} · spacing ${formatLength(result.distanceBetweenBends, unit)}`
        : `Spacing ${formatLength(result.distanceBetweenBends, unit)} · shrink ${formatLength(result.shrink, unit)}`,
      timestamp: Date.now(),
      params: {
        heightText,
        angle,
        obstacleDistanceText: obsTrim || undefined,
        specKey: specKey(spec),
        unit,
      },
      signature: `offset|${heightInches}|${angle}|${obstacleOpen && obstacleInches !== null ? obstacleInches : ''}|${specKey(spec)}|${unit}`,
    };
  }, [angle, heightInches, heightText, obstacleDistanceText, obstacleInches, obstacleOpen, result, spec, tapeMarks, unit]);

  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  const activeSignature = focused ? historyEntry?.signature ?? null : null;
  useHistoryAutoSave(historyEntry, 800, focused);
  const noteReviewInteraction = useReviewOnSuccessfulCalc(activeSignature, feasibility?.status);
  useCalculatorAnalytics('offset', activeSignature, { unitSystem });
  useFirebaseCalculationCompleted('offset', activeSignature, { unitSystem, unitMode: unit });

  const handleClear = useCallback(() => {
    setMemory({ heightText: '', angle: DEFAULT_ANGLE, obstacleDistanceText: '' });
    setHeightInches(null);
    setObstacleInches(null);
    setObstacleOpen(false);
  }, [setMemory]);

  const distance = calibratedDistance !== null ? formatMeasurement(calibratedDistance, unit) : undefined;
  const distanceSub = calibratedDistance !== null ? formatTotalInchesHint(calibratedDistance, unit) ?? undefined : undefined;
  const shrink = result ? formatMeasurement(result.shrink, unit) : undefined;
  const shrinkSub = result ? formatTotalInchesHint(result.shrink, unit) ?? undefined : undefined;
  const validMarks = tapeMarks && !tapeMarks.insufficientRun ? tapeMarks : null;
  const mark1Measurement = validMarks ? formatMeasurement(validMarks.markNearEnd, unit) : undefined;
  const mark1Sub = validMarks ? formatTotalInchesHint(validMarks.markNearEnd, unit) ?? undefined : undefined;
  const mark2Measurement = validMarks ? formatMeasurement(validMarks.markAtObstacle, unit) : undefined;
  const mark2Sub = validMarks ? formatTotalInchesHint(validMarks.markAtObstacle, unit) ?? undefined : undefined;
  const copyText = result && calibratedDistance !== null
    ? buildOffsetCopyText({
        angle,
        spacing: calibratedDistance,
        shrink: result.shrink,
        mark1: validMarks ? validMarks.markNearEnd : null,
        mark2: validMarks ? validMarks.markAtObstacle : null,
        unit,
      })
    : null;
  const datumLabel = isHookDatum(spec) ? t('stub.datumHook') : t('stub.datumArrow');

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
        <View style={styles.presetRow}>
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
            ? (['50', '100', '150', '200', '250'] as const)
            : (['2', '4', '6', '8', '10'] as const)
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

      <View style={{ marginTop: theme.spacing.sm }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: obstacleOpen }}
          onPress={() => {
            if (obstacleOpen) {
              setObstacleOpen(false);
              setObstacleDistanceText('');
              setObstacleInches(null);
            } else {
              setObstacleOpen(true);
            }
          }}
          style={styles.optionalToggle}
        >
          <Text
            style={{
              color: theme.colors.accentText,
              fontSize: theme.fontSize.secondary,
              fontWeight: theme.fontWeight.semibold,
            }}
          >
            {obstacleOpen ? t('offset.hideObstacleDistance') : t('offset.addObstacleDistance')}
          </Text>
        </Pressable>
        {obstacleOpen ? (
          <View style={{ marginTop: theme.spacing.xs }}>
            <ImperialInput
              label={t('offset.obstacleDistanceLabel')}
              value={obstacleDistanceText}
              onChangeText={(text) => { noteReviewInteraction(); setObstacleDistanceText(text); }}
              onParsedChange={setObstacleInches}
              unit={unit}
              placeholder={unit === 'metric' ? '900 mm' : '36"'}
            />
          </View>
        ) : null}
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
          label: t('offset.markSpacing'),
          value: distance?.value,
          unit: distance?.unit,
          subvalue: distanceSub,
        }}
        rows={[
          ...(validMarks
            ? [
                {
                  label: t('offset.mark1NearEnd'),
                  value: mark1Measurement?.value,
                  unit: mark1Measurement?.unit,
                  subvalue: mark1Sub,
                },
                {
                  label: t('offset.mark2AtObstacle'),
                  value: mark2Measurement?.value,
                  unit: mark2Measurement?.unit,
                  subvalue: mark2Sub,
                },
              ]
            : []),
          {
            label: t('shrink.shrink'),
            value: shrink?.value,
            unit: shrink?.unit,
            subvalue: shrinkSub,
          },
          { label: t('table.multiplier'), value: result ? `× ${result.multiplier.toFixed(1)}` : undefined },
        ]}
        hint={!result ? t('calc.enterValuesHint') : undefined}
      />

      <WarningBar warnings={warnings} />

      <FeasibilityPanel
        result={feasibility}
        isPro={access === 'unlocked'}
        unit={unit}
        onCheckFeasibility={() =>
          navigation.navigate('Paywall', { triggerSource: 'offset_feasibility', intent: { kind: 'feasibility', screen: 'Offset' } })
        }
      />

      {diagramInput ? (
        <BendGuide
          input={diagramInput}
          defaultExpanded={route.params?.expandDiagram ? true : undefined}
          summary={
            feasibility?.status !== 'impossible' &&
            calibratedDistance !== null &&
            result !== null &&
            !tapeMarks?.insufficientRun
              ? validMarks
                ? t('offset.guideWithMarks', {
                    mark1: formatLength(validMarks.markNearEnd, unit),
                    mark2: formatLength(validMarks.markAtObstacle, unit),
                    shrink: formatLength(result.shrink, unit),
                    datum: datumLabel,
                    angle,
                  })
                : t('offset.guideWithDatum', {
                    distance: formatLength(calibratedDistance, unit),
                    shrink: formatLength(result.shrink, unit),
                    datum: datumLabel,
                    angle,
                  })
              : undefined
          }
        />
      ) : null}

      <BenderStatusBanner
        profile={activeProfile}
        isPro={access === 'unlocked'}
        showCalibrateCta={result !== null}
        onCalibrate={() => {
          trackEvent('calibration_cta_click', { source: 'offset_result' });
          navigation.navigate('GuidedCalibration', { entrySource: 'offset_calibration' });
        }}
      />
      <ExpectedActualFeedback
        profile={activeProfile}
        expectedInches={calibratedDistance}
        label={t('offset.markSpacing')}
        unit={unit}
      />

      <ResultActions copyText={copyText} toolName="offset" onClear={handleClear} />
    </>
  );

  return <WebCalcShell title={t('home.tool.offset.name')} left={leftColumn} right={rightColumn} />;
}

const styles = StyleSheet.create({
  presetRow: {
    marginTop: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  quickPresetChip: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 36,
    justifyContent: 'center',
  },
  quickPresetText: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  optionalToggle: {
    minHeight: 40,
    justifyContent: 'center',
  },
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
});
