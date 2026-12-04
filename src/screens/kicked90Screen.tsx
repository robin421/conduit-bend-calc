import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { isHookDatum, resolveSpecKey, specKey } from '../calculators/geometry/benderSpecs';
import { calculateKicked90 } from '../calculators/kicked90/kicked90';
import { kicked90Warnings } from '../calculators/warnings/warnings';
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
import { kicked90Feasibility } from '../calculators/feasibility/feasibility';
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

type Props = NativeStackScreenProps<CalcStackParamList, 'Kicked90'>;

/** 解析 kick 角：0 < κ < 90 的数字，非法返回 null。 */
function parseKickAngle(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0 || value >= 90) {
    return null;
  }
  return value;
}

export default function Kicked90Screen({ route, navigation }: Props) {
  const theme = useTheme();
  const { t } = useI18n();
  const focused = useIsFocused();
  const { unit } = useUnitSystem();
  const [memory, setMemory] = useScreenMemory('kicked90', {
    kickText: '',
    lengthText: '',
  });
  const { kickText, lengthText } = memory;
  const [lengthInches, setLengthInches] = useState<number | null>(null);
  const { spec, setSpec, loaded: specLoaded } = useBenderSpec();
  const { specs: customSpecs, ready: customSpecsReady } = useCustomSpecs();
  const { activeProfile } = useBenderProfiles();
  const { access } = useProAccess();

  /** 材质跟随已保存的弯管器，约束本屏规格选择。 */
  const [conduitType, setConduitType] = useState<ConduitType>(() => matchesConduitType(spec.conduit, 'Rigid') ? 'Rigid' : 'EMT');
  const materialInitialized = useRef(false);

  const setKickText = useCallback(
    (text: string) => setMemory((prev) => ({ ...prev, kickText: text })),
    [setMemory],
  );
  const setLengthText = useCallback(
    (text: string) => setMemory((prev) => ({ ...prev, lengthText: text })),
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
    if (backfill.kickText !== undefined) {
      setKickText(backfill.kickText);
    }
    if (backfill.lengthText !== undefined) {
      setLengthText(backfill.lengthText);
    }
    if (backfill.specKey) {
      const resolved = resolveSpecKey(backfill.specKey, customSpecs);
      if (resolved) {
        setConduitType(matchesConduitType(resolved.conduit, 'Rigid') ? 'Rigid' : 'EMT');
        setSpec(resolved);
      }
    }
  }, [backfill, customSpecs, customSpecsReady, focused]);

  const kickAngle = useMemo(() => parseKickAngle(kickText), [kickText]);

  const result = useMemo(() => {
    if (kickAngle === null || lengthInches === null) {
      return null;
    }
    return calculateKicked90(kickAngle, lengthInches, spec.centerlineRadius);
  }, [kickAngle, lengthInches, spec]);

  const diagramInput = useMemo<DiagramInput | null>(() => {
    if (!result) {
      return null;
    }
    return {
      kind: 'kicked90',
      unit,
      kickAngleDeg: result.kickAngleDeg,
      straightLength: result.straightLength,
      totalGain: result.totalGain,
    };
  }, [result, unit]);

  const warnings = useMemo(() => {
    if (kickAngle === null || lengthInches === null) {
      return [];
    }
    return kicked90Warnings(kickAngle, lengthInches, spec);
  }, [kickAngle, lengthInches, spec]);

  const feasibility = useMemo(() => {
    if (kickAngle === null || lengthInches === null) {
      return null;
    }
    return kicked90Feasibility(kickAngle, lengthInches, spec, unit);
  }, [kickAngle, lengthInches, spec, unit]);

  const historyEntry = useMemo<HistoryEntry | null>(() => {
    if (!result || kickAngle === null || lengthInches === null) {
      return null;
    }
    return {
      id: createHistoryId(),
      kind: 'kicked90',
      title: 'Kicked 90°',
      inputSummary: `kick ${kickText.trim()}° · straight ${lengthText.trim()}`,
      resultSummary: `Total gain ${formatLength(result.totalGain, unit)}`,
      timestamp: Date.now(),
      params: { kickText, lengthText, specKey: specKey(spec), unit },
      signature: `kicked90|${kickAngle}|${lengthInches}|${specKey(spec)}|${unit}`,
    };
  }, [kickAngle, kickText, lengthInches, lengthText, result, spec, unit]);

  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  const activeSignature = focused ? historyEntry?.signature ?? null : null;
  useHistoryAutoSave(historyEntry, 800, focused);
  const noteReviewInteraction = useReviewOnSuccessfulCalc(activeSignature, feasibility?.status);
  useCalculatorAnalytics('kicked90', activeSignature, { unitSystem });
  useFirebaseCalculationCompleted('kicked90', activeSignature, { unitSystem, unitMode: unit });

  const handleClear = useCallback(() => {
    setMemory({ kickText: '', lengthText: '' });
    setLengthInches(null);
  }, [setMemory]);

  const kickInvalid = kickText.trim() !== '' && kickAngle === null;

  let hint: string | undefined;
  if (kickAngle === null || lengthInches === null) {
    hint = kickInvalid ? t('kicked90.kickAngleError') : t('calc.enterValuesHint');
  }

  const calibratedGain =
    result !== null ? applyCalibrationOffset(result.totalGain, activeProfile) : null;
  const gainMeasurement =
    calibratedGain !== null ? formatMeasurement(calibratedGain, unit) : undefined;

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
        <Text
          style={{
            color: theme.colors.textSecondary,
            fontSize: theme.fontSize.secondary,
            marginBottom: theme.spacing.sm,
          }}
        >
          {t('kicked90.kickAngleInputLabel')}
        </Text>
        <TextInput
          value={kickText}
          onChangeText={(text) => { noteReviewInteraction(); setKickText(text); }}
          placeholder={t('kicked90.kickAnglePlaceholder')}
          placeholderTextColor={theme.colors.textSecondary}
          selectionColor={theme.colors.selection}
          cursorColor={theme.colors.accentText}
          keyboardType="decimal-pad"
          autoCapitalize="none"
          autoCorrect={false}
          style={[
            styles.input,
            {
              backgroundColor: theme.colors.background,
              borderColor: kickInvalid
                ? theme.colors.error
                : theme.colors.border,
              borderRadius: theme.radius,
              color: theme.colors.textPrimary,
              fontSize: theme.fontSize.title,
              paddingHorizontal: theme.spacing.md,
              paddingVertical: Platform.OS === 'android' ? 8 : 12,
            },
          ]}
        />
        <View style={{ marginTop: theme.spacing.sm }}>
          <ImperialInput
            label={t('kicked90.straightLengthLabel')}
            value={lengthText}
            onChangeText={(text) => { noteReviewInteraction(); setLengthText(text); }}
            onParsedChange={setLengthInches}
            unit={unit}
            placeholder={unit === 'metric' ? t('placeholder.mm250') : t('placeholder.inch10')}
          />
        </View>
      </View>
    </Card>
  );

  const rightColumn = (
    <>
      <ResultGroup
        hero={{
          label: t('kicked90.totalGainHero'),
          value: gainMeasurement?.value,
          unit: gainMeasurement?.unit,
          subvalue:
            calibratedGain !== null
              ? formatTotalInchesHint(calibratedGain, unit) ?? undefined
              : undefined,
        }}
        hint={hint}
      />

      <WarningBar warnings={warnings} />

      <FeasibilityPanel
        result={feasibility}
        isPro={access === 'unlocked'}
        unit={unit}
        onCheckFeasibility={() =>
          navigation.navigate('Paywall', { triggerSource: 'kicked_90_feasibility', intent: { kind: 'feasibility', screen: 'Kicked90' } })
        }
      />

      {diagramInput && result ? (
        <BendGuide
          input={diagramInput}
          summary={t('kicked90.guideSummary', {
            datum: isHookDatum(spec) ? t('stub.datumHook') : t('stub.datumArrow'),
            distance: formatLength(result.marks[1]?.developedInches ?? 0, unit),
            angle: result.kickAngleDeg,
          })}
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
            {t('kicked90.markLayoutTitle')}
          </Text>
          {result.marks.map((mark) => (
            <View key={mark.id} style={styles.markRow}>
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    color: theme.colors.textPrimary,
                    fontSize: theme.fontSize.body,
                    fontWeight: theme.fontWeight.semibold,
                  }}
                >
                  {mark.id === 1 ? t('kicked90.mark1Label') : t('kicked90.mark2Label')}
                </Text>
                <Text
                  style={{
                    color: theme.colors.textSecondary,
                    fontSize: theme.fontSize.secondary,
                    marginTop: 2,
                  }}
                >
                  {mark.id === 1
                    ? t('kicked90.mark1Instruction')
                    : t('kicked90.mark2Instruction')}
                </Text>
              </View>
              <Text
                style={{
                  color: theme.colors.primaryText,
                  fontSize: theme.fontSize.body,
                  fontWeight: theme.fontWeight.semibold,
                  fontVariant: ['tabular-nums'],
                  marginLeft: theme.spacing.sm,
                }}
              >
                {mark.developedInches === 0
                  ? t('calc.start')
                  : `+${formatLength(mark.developedInches, unit)}`}
              </Text>
            </View>
          ))}
          <Text
            style={{
              color: theme.colors.textSecondary,
              fontSize: theme.fontSize.secondary,
            }}
          >
            {t('kicked90.layoutNote', {
              distance: formatLength(result.marks[1]?.developedInches ?? 0, unit),
              angle: result.kickAngleDeg,
            })}
          </Text>
        </Card>
      ) : null}

      <BenderStatusBanner
        profile={activeProfile}
        isPro={access === 'unlocked'}
        showCalibrateCta={result !== null}
        onCalibrate={() => {
          trackEvent('calibration_cta_click', { source: 'kicked_90_result' });
          navigation.navigate('GuidedCalibration', { entrySource: 'kicked_90_calibration' });
        }}
      />
      <ExpectedActualFeedback
        profile={activeProfile}
        expectedInches={calibratedGain}
        label={t('kicked90.totalGainShort')}
        unit={unit}
      />

      <BigButton title={t('common.clear')} variant="secondary" onPress={handleClear} />
    </>
  );

  return <WebCalcShell title={t('home.tool.kicked90.name')} left={leftColumn} right={rightColumn} />;
}

const styles = StyleSheet.create({
  input: {
    minHeight: 56,
    borderWidth: StyleSheet.hairlineWidth,
    fontVariant: ['tabular-nums'],
  },
  markRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
