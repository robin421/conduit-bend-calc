import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { kicked90Feasibility } from '../calculators/feasibility/feasibility';
import {
  isHookDatum,
  resolveSpecKey,
  specKey,
} from '../calculators/geometry/benderSpecs';
import { calculateKicked90 } from '../calculators/kicked90/kicked90';
import { kicked90Warnings } from '../calculators/warnings/warnings';
import type { DiagramInput } from '../calculators/diagrams/diagrams.ts';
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
import { useTheme } from '../theme';

type Props = NativeStackScreenProps<CalcStackParamList, 'Kicked90'>;

const KICK_PRESETS = ['10', '15', '22.5', '30', '45'] as const;
const KICKED90_LENGTH_KEYS = ['lengthText'] as const;

export default function Kicked90Screen({ route, navigation }: Props) {
  const theme = useTheme();
  const { t } = useI18n();
  const focused = useIsFocused();
  const { unit } = useUnitSystem();

  const [memory, setMemory] = useWorkbenchMemory(
    'kicked90',
    {
      kickText: '15',
      lengthText: unit === 'metric' ? '250' : '10"',
      inputUnit: unit as UnitSystem,
    },
    unit,
    KICKED90_LENGTH_KEYS,
  );
  const { kickText, lengthText } = memory;
  // 渲染时直接解析：换弯形、换单位的那一帧就是最终数值，不会先显示旧值再跳一下。
  const kickAngle = useMemo(() => parseFieldValue(kickText, unit, true), [kickText, unit]);
  const lengthInches = useMemo(() => parseFieldValue(lengthText, unit), [lengthText, unit]);
  const [kickOpenToken, setKickOpenToken] = useState(0);
  const [userTouched, setUserTouched] = useState<boolean>(
    () => Boolean(route.params?.backfill),
  );

  const { spec, setSpec } = useBenderSpec();
  const { specs: customSpecs, ready: customSpecsReady } = useCustomSpecs();
  const { activeProfile } = useBenderProfiles();
  const { access } = useProAccess();

  useEffect(() => {
    if (focused) {
      saveLastBendRoute('Kicked90');
    }
  }, [focused]);

  const setKickText = useCallback(
    (text: string) => {
      setUserTouched(true);
      setMemory((prev) => ({ ...prev, kickText: text }));
    },
    [setMemory],
  );
  const setLengthText = useCallback(
    (text: string) => {
      setUserTouched(true);
      setMemory((prev) => ({ ...prev, lengthText: text }));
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
      ...(backfill.kickText !== undefined ? { kickText: backfill.kickText ?? prev.kickText } : {}),
      ...(backfill.lengthText !== undefined ? { lengthText: backfill.lengthText ?? prev.lengthText } : {}),
    }));
    if (backfill.specKey) {
      const resolved = resolveSpecKey(backfill.specKey, customSpecs);
      if (resolved) setSpec(resolved);
    }
  }, [backfill, customSpecs, customSpecsReady, focused, setMemory, setSpec, unit]);

  const result = useMemo(() => {
    if (kickAngle === null || lengthInches === null) return null;
    return calculateKicked90(kickAngle, lengthInches, spec.centerlineRadius);
  }, [kickAngle, lengthInches, spec]);

  const calibratedGain =
    result !== null ? applyCalibrationOffset(result.totalGain, activeProfile) : null;

  const mark2Inches = result?.marks[1]?.developedInches ?? null;
  const diagramInput = useMemo<DiagramInput | null>(() => {
    if (!result || mark2Inches === null) return null;
    return {
      kind: 'kicked90',
      unit,
      datum: isHookDatum(spec) ? 'hook' : 'arrow',
      kickAngleDeg: result.kickAngleDeg,
      straightLength: result.straightLength,
      mark2Inches,
      totalGain: calibratedGain ?? result.totalGain,
    };
  }, [result, unit, spec, calibratedGain, mark2Inches]);

  const warnings = useMemo(() => {
    if (kickAngle === null || lengthInches === null) return [];
    return kicked90Warnings(kickAngle, lengthInches, spec);
  }, [kickAngle, lengthInches, spec]);

  const feasibility = useMemo(() => {
    if (kickAngle === null || lengthInches === null) return null;
    return kicked90Feasibility(kickAngle, lengthInches, spec, unit);
  }, [kickAngle, lengthInches, spec, unit]);

  const historyEntry = useMemo<HistoryEntry | null>(() => {
    if (!userTouched || !result || calibratedGain === null || kickAngle === null || lengthInches === null) return null;
    const calTag =
      Math.abs(activeProfile.calibrationOffset) > 1e-6
        ? `|cal:${activeProfile.calibrationOffset}`
        : '';
    return {
      id: createHistoryId(),
      kind: 'kicked90',
      title: 'Kicked 90°',
      inputSummary: `kick ${kickText.trim()}° · straight ${lengthText.trim()}`,
      resultSummary: `Total gain ${formatLength(calibratedGain, unit)}`,
      timestamp: Date.now(),
      params: { kickText, lengthText, specKey: specKey(spec), unit },
      signature: `kicked90|${kickAngle}|${lengthInches}|${specKey(spec)}|${unit}${calTag}`,
    };
  }, [activeProfile.calibrationOffset, calibratedGain, kickAngle, kickText, lengthInches, lengthText, result, spec, unit, userTouched]);

  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  const activeSignature = focused && userTouched ? historyEntry?.signature ?? null : null;
  useHistoryAutoSave(historyEntry, undefined, focused && userTouched);
  const noteReviewInteraction = useReviewOnSuccessfulCalc(activeSignature, feasibility?.status);
  useWorkbenchTracking({
    route: 'Kicked90',
    focused,
    specKeyValue: specKey(spec),
    activeSignature,
    onUserTouched: () => setUserTouched(true),
    onReviewInteraction: noteReviewInteraction,
  });
  useCalculatorAnalytics('kicked90', activeSignature, { unitSystem });
  useFirebaseCalculationCompleted('kicked90', activeSignature, { unitSystem, unitMode: unit, conduitSize: conduitSizeForSpec(spec) });

  const gainMeasurement =
    calibratedGain !== null ? formatMeasurement(calibratedGain, unit) : undefined;
  const mark2Measurement =
    mark2Inches !== null ? formatMeasurement(mark2Inches, unit) : undefined;
  const copyText =
    result && calibratedGain !== null && mark2Inches !== null
      ? `Kicked 90° (${result.kickAngleDeg}°): Total gain ${formatLength(calibratedGain, unit)}, Mark 1 → Mark 2 ${formatLength(mark2Inches, unit)}`
      : null;

  const c = theme.colors;

  const telemetry = (
    <FieldTelemetryCard
      heroLabel={t('workbench.totalGain')}
      heroValue={gainMeasurement?.value}
      heroUnit={gainMeasurement?.unit}
      heroSubvalue={
        calibratedGain !== null
          ? formatTotalInchesHint(calibratedGain, unit) ?? undefined
          : undefined
      }
      secondary={[
        {
          label: 'M1 → M2',
          value: mark2Measurement?.value,
          unit: mark2Measurement?.unit,
          accent: true,
        },
        {
          label: t('workbench.anglesShort'),
          value: kickAngle !== null ? `90°/${kickAngle}°` : undefined,
          accent: false,
        },
      ]}
      feasibility={feasibility}
      isPro={access === 'unlocked'}
      unit={unit}
      onUnlockProFeasibility={() =>
        navigation.navigate('Paywall', {
          triggerSource: 'kicked_90_feasibility',
          intent: { kind: 'feasibility', screen: 'Kicked90' },
        })
      }
      marksRow={
        mark2Inches !== null
          ? [
              { tag: 'M1', value: '90°' },
              { tag: 'M2', value: `+${formatLength(mark2Inches, unit)}`, accent: true },
            ]
          : []
      }
      rulerInches={mark2Inches}
      copyText={copyText}
      onSaveHistory={historyEntry ? () => { void saveHistory(historyEntry, 'manual'); } : null}
      toolName="kicked90"
      emptyHint={t('calc.enterValuesHint')}
    />
  );

  const diagram =
    diagramInput && result ? (
      <BendGuide
        input={diagramInput}
        height={200}
        toolName="kicked90"
        summary={t('kicked90.guideSummary', {
          datum: isHookDatum(spec) ? t('stub.datumHook') : t('stub.datumArrow'),
          distance: formatLength(result.marks[1]?.developedInches ?? 0, unit),
          angle: result.kickAngleDeg,
        })}
      />
    ) : null;

  const controls = (
    <Card style={styles.controlCard}>
      <FractionField
        label={t('kicked90.straightLengthLabel')}
        value={lengthText}
        toolName="kicked90"
        disableUnitSanitize
        onNext={() => setKickOpenToken((n) => n + 1)}
        onChangeText={(text) => {
          noteReviewInteraction();
          setLengthText(text);
        }}
        unit={unit}
        placeholder={unit === 'metric' ? t('placeholder.mm250') : t('placeholder.inch10')}
      />

      <FractionField
        label={t('kicked90.kickAngleInputLabel')}
        value={kickText}
        toolName="kicked90"
        disableUnitSanitize
        openRequestToken={kickOpenToken}
        onChangeText={(text) => {
          noteReviewInteraction();
          setKickText(text);
        }}
        unit={unit}
        angleMode
        placeholder="15"
      />

      <View style={styles.presetRow}>
        {KICK_PRESETS.map((deg) => {
          const isSelected = kickText.trim().replace(/°$/, '') === deg;
          return (
            <Pressable
              key={deg}
              accessibilityRole="button"
              onPress={() => {
                noteReviewInteraction();
                setKickText(deg);
              }}
              style={[
                styles.chip,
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
                {`${deg}°`}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );

  return (
    <BendWorkbenchShell
      activeRoute="Kicked90"
      title={t('home.tool.kicked90.name')}
      telemetry={telemetry}
      warnings={warnings.length > 0 ? <WarningBar warnings={warnings} /> : undefined}
      diagram={diagram}
      controls={controls}
      extra={activeSignature ? <PostCalcCtaCard pageSlug="Kicked90" /> : undefined}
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
    gap: 6,
  },
  chip: {
    flex: 1,
    minHeight: 38,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
