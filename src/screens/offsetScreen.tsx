import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { calculateOffset } from '../calculators/offset/offset';
import { offsetWarnings } from '../calculators/warnings/warnings';
import { resolveSpecKey, specKey } from '../calculators/geometry/benderSpecs';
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
import { conduitSizeForSpec } from '../lib/conduitSize';
import { PostCalcCtaCard } from '../components/playStoreCta';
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
import { formatLength, formatMeasurement } from '../lib/units';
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
  });
  const { heightText, angle } = memory;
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
    if (heightInches === null) {
      return null;
    }
    return calculateOffset(heightInches, angle, spec.centerlineRadius);
  }, [angle, heightInches, spec]);

  const diagramInput = useMemo<DiagramInput | null>(() => {
    if (!result || heightInches === null) {
      return null;
    }
    return {
      kind: 'offset',
      unit,
      height: heightInches,
      thetaDeg: angle,
      spacingDisplay: result.distanceBetweenBends,
      shrinkDisplay: result.shrink,
    };
  }, [result, heightInches, angle, unit]);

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
    if (!result || heightInches === null) {
      return null;
    }
    return {
      id: createHistoryId(),
      kind: 'offset',
      title: 'Offset Bend',
      inputSummary: `${heightText.trim()} · ${angle}°`,
      resultSummary: `Spacing ${formatLength(result.distanceBetweenBends, unit)} · shrink ${formatLength(result.shrink, unit)}`,
      timestamp: Date.now(),
      params: { heightText, angle, specKey: specKey(spec), unit },
      signature: `offset|${heightInches}|${angle}|${specKey(spec)}|${unit}`,
    };
  }, [angle, heightInches, heightText, result, spec, unit]);

  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  const activeSignature = focused ? historyEntry?.signature ?? null : null;
  useHistoryAutoSave(historyEntry, 800, focused);
  const noteReviewInteraction = useReviewOnSuccessfulCalc(activeSignature, feasibility?.status);
  useCalculatorAnalytics('offset', activeSignature, { unitSystem });
  useFirebaseCalculationCompleted('offset', activeSignature, { unitSystem, unitMode: unit, conduitSize: conduitSizeForSpec(spec) });

  const handleClear = useCallback(() => {
    setMemory({ heightText: '', angle: DEFAULT_ANGLE });
    setHeightInches(null);
  }, [setMemory]);

  const calibratedDistance = result
    ? applyCalibrationOffset(result.distanceBetweenBends, activeProfile)
    : null;
  const distance = calibratedDistance !== null ? formatMeasurement(calibratedDistance, unit) : undefined;
  const shrink = result ? formatMeasurement(result.shrink, unit) : undefined;
  const copyText = result && calibratedDistance !== null
    ? buildOffsetCopyText({ angle, spacing: calibratedDistance, shrink: result.shrink, mark1: null, mark2: null, unit })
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
        hero={{ label: t('offset.markSpacing'), value: distance?.value, unit: distance?.unit }}
        rows={[
          { label: t('shrink.shrink'), value: shrink?.value, unit: shrink?.unit },
          { label: t('table.multiplier'), value: result ? `× ${result.multiplier.toFixed(1)}` : undefined },
        ]}
        hint={!result ? t('calc.enterValuesHint') : undefined}
      />
      {activeSignature ? <PostCalcCtaCard pageSlug="Offset" /> : null}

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
          summary={
            feasibility?.status !== 'impossible' && calibratedDistance !== null
              ? t('offset.guideSummary', {
                  distance: formatLength(calibratedDistance, unit),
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
