import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  offsetFeasibility,
  type FeasibilityStatus,
} from '../calculators/feasibility/feasibility';
import {
  isHookDatum,
  resolveSpecKey,
  specKey,
} from '../calculators/geometry/benderSpecs';
import { calculateOffset, calculateOffsetMarks } from '../calculators/offset/offset';
import { offsetWarnings } from '../calculators/warnings/warnings';
import type { DiagramInput } from '../calculators/diagrams/diagrams.ts';
import AngleBar from '../components/angleBar';
import BendGuide from '../components/bendGuide';
import BendWorkbenchShell from '../components/bendWorkbenchShell';
import Card from '../components/card';
import { PostCalcCtaCard } from '../components/playStoreCta';
import { conduitSizeForSpec } from '../lib/conduitSize';
import FieldTelemetryCard, {
  type TelemetryMarkItem,
} from '../components/fieldTelemetryCard';
import FractionField from '../components/fractionField';
import WarningBar from '../components/warningBar';
import { OFFSET_ANGLES, type OffsetAngle } from '../constants';
import { useI18n } from '../i18n';
import { useCalculatorAnalytics } from '../lib/analytics';
import { useBenderProfiles } from '../lib/benderProfileStore';
import { useBenderSpec } from '../lib/benderSpecStore';
import { buildOffsetCopyText } from '../lib/copyResult';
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

type Props = NativeStackScreenProps<CalcStackParamList, 'Offset'>;

const DEFAULT_ANGLE: OffsetAngle = 30;
const IMPERIAL_PRESETS = ['2', '4', '6', '8', '10'] as const;
const METRIC_PRESETS = ['50', '100', '150', '200', '250'] as const;
const OFFSET_LENGTH_KEYS = ['heightText', 'obstacleDistanceText'] as const;

export default function OffsetScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const { t } = useI18n();
  const focused = useIsFocused();
  const { unit } = useUnitSystem();

  const defaultHeightText = unit === 'metric' ? '150' : '6"';
  const [memory, setMemory] = useWorkbenchMemory(
    'offset',
    {
      heightText: defaultHeightText,
      angle: DEFAULT_ANGLE,
      obstacleDistanceText: '',
      inputUnit: unit as UnitSystem,
    },
    unit,
    OFFSET_LENGTH_KEYS,
  );
  const { heightText, angle, obstacleDistanceText } = memory;
  // 渲染时直接解析：换弯形、换单位的那一帧就是最终数值，不会先显示旧值再跳一下。
  const heightInches = useMemo(() => parseFieldValue(heightText, unit), [heightText, unit]);
  const obstacleInches = useMemo(() => parseFieldValue(obstacleDistanceText, unit), [obstacleDistanceText, unit]);
  const [distanceOpenToken, setDistanceOpenToken] = useState(0);
  const sharedObstacleHeight = useSharedObstacleHeight();
  const [obstacleOpen, setObstacleOpen] = useState<boolean>(() =>
    route.params?.backfill
      ? Boolean(route.params.backfill.obstacleDistanceText?.trim())
      : obstacleDistanceText.trim() !== '',
  );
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
      saveLastBendRoute('Offset');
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
  const setObstacleDistanceText = useCallback(
    (text: string) => {
      setUserTouched(true);
      setMemory((prev) => ({ ...prev, obstacleDistanceText: text }));
    },
    [setMemory],
  );

  useEffect(() => {
    if (obstacleDistanceText.trim() !== '') {
      setObstacleOpen(true);
    }
  }, [obstacleDistanceText]);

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
      obstacleDistanceText:
        backfill.obstacleDistanceText !== undefined ? (backfill.obstacleDistanceText ?? '') : '',
    }));
    if (backfill.obstacleDistanceText !== undefined) {
      setObstacleOpen(backfill.obstacleDistanceText.trim() !== '');
    } else {
      setObstacleOpen(false);
    }
    if (backfill.specKey) {
      const resolved = resolveSpecKey(backfill.specKey, customSpecs);
      if (resolved) {
        setSpec(resolved);
      }
    }
  }, [backfill, customSpecs, customSpecsReady, focused, setMemory, setSpec, unit]);

  const result = useMemo(() => {
    if (heightInches === null) return null;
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

  const feasibility = useMemo(() => {
    if (!result) return null;
    return offsetFeasibility(result.geometry.vertexSpacing, angle, spec, unit);
  }, [angle, result, spec, unit]);

  // 预计算 6 个角度可行性状态，给 AngleBar 渲染即时琥珀/红色小圆点
  const feasibilityByAngle = useMemo(() => {
    if (heightInches === null) return undefined;
    const map: Partial<Record<OffsetAngle, FeasibilityStatus>> = {};
    for (const a of OFFSET_ANGLES) {
      const r = calculateOffset(heightInches, a, spec.centerlineRadius);
      if (r) {
        map[a] = offsetFeasibility(r.geometry.vertexSpacing, a, spec, unit).status;
      }
    }
    return map;
  }, [heightInches, spec, unit]);

  const diagramInput = useMemo<DiagramInput | null>(() => {
    if (!result || heightInches === null) return null;
    return {
      kind: 'offset',
      unit,
      datum: isHookDatum(spec) ? 'hook' : 'arrow',
      height: heightInches,
      thetaDeg: angle,
      spacingDisplay: calibratedDistance ?? result.distanceBetweenBends,
      shrinkDisplay: result.shrink,
      mark1Inches: tapeMarks && !tapeMarks.insufficientRun ? tapeMarks.markNearEnd : undefined,
      mark2Inches: tapeMarks && !tapeMarks.insufficientRun ? tapeMarks.markAtObstacle : undefined,
    };
  }, [result, heightInches, angle, unit, spec, calibratedDistance, tapeMarks]);

  const warnings = useMemo(() => {
    if (!result) return [];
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

  const historyEntry = useMemo<HistoryEntry | null>(() => {
    if (!userTouched || !result || calibratedDistance === null || heightInches === null) return null;
    const obsTrim = obstacleOpen ? obstacleDistanceText.trim() : '';
    const hasValidMarks = tapeMarks && !tapeMarks.insufficientRun;
    const calTag =
      Math.abs(activeProfile.calibrationOffset) > 1e-6
        ? `|cal:${activeProfile.calibrationOffset}`
        : '';
    return {
      id: createHistoryId(),
      kind: 'offset',
      title: 'Offset Bend',
      inputSummary: obsTrim
        ? `${heightText.trim()} · ${angle}° · @ ${obsTrim}`
        : `${heightText.trim()} · ${angle}°`,
      resultSummary: hasValidMarks
        ? `M1 ${formatLength(tapeMarks.markNearEnd, unit)} · M2 ${formatLength(tapeMarks.markAtObstacle, unit)} · spacing ${formatLength(calibratedDistance, unit)}`
        : `Spacing ${formatLength(calibratedDistance, unit)} · shrink ${formatLength(result.shrink, unit)}`,
      timestamp: Date.now(),
      params: {
        heightText,
        angle,
        obstacleDistanceText: obsTrim || undefined,
        specKey: specKey(spec),
        unit,
      },
      signature: `offset|${heightInches}|${angle}|${obstacleOpen && obstacleInches !== null ? obstacleInches : ''}|${specKey(spec)}|${unit}${calTag}`,
    };
  }, [activeProfile.calibrationOffset, angle, calibratedDistance, heightInches, heightText, obstacleDistanceText, obstacleInches, obstacleOpen, result, spec, tapeMarks, unit, userTouched]);

  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  const activeSignature = focused && userTouched ? historyEntry?.signature ?? null : null;
  useHistoryAutoSave(historyEntry, undefined, focused && userTouched);
  const noteReviewInteraction = useReviewOnSuccessfulCalc(activeSignature, feasibility?.status);
  useWorkbenchTracking({
    route: 'Offset',
    focused,
    specKeyValue: specKey(spec),
    activeSignature,
    onUserTouched: () => setUserTouched(true),
    onReviewInteraction: noteReviewInteraction,
  });
  useCalculatorAnalytics('offset', activeSignature, { unitSystem });
  useFirebaseCalculationCompleted('offset', activeSignature, { unitSystem, unitMode: unit, conduitSize: conduitSizeForSpec(spec) });

  const distance = calibratedDistance !== null ? formatMeasurement(calibratedDistance, unit) : undefined;
  const distanceSub = calibratedDistance !== null ? formatTotalInchesHint(calibratedDistance, unit) ?? undefined : undefined;
  const shrink = result ? formatMeasurement(result.shrink, unit) : undefined;
  const validMarks = tapeMarks && !tapeMarks.insufficientRun ? tapeMarks : null;
  const copyText =
    result && calibratedDistance !== null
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
  const marksRow: TelemetryMarkItem[] = validMarks
    ? [
        { tag: 'M1', value: formatLength(validMarks.markNearEnd, unit) },
        { tag: 'M2', value: formatLength(validMarks.markAtObstacle, unit), accent: true },
      ]
    : calibratedDistance !== null
      ? [{ tag: 'M1 → M2', value: formatLength(calibratedDistance, unit) }]
      : [];

  const presets = unit === 'metric' ? METRIC_PRESETS : IMPERIAL_PRESETS;
  const c = theme.colors;

  const telemetry = (
    <FieldTelemetryCard
      heroLabel={t('workbench.betweenBends')}
      heroValue={distance?.value}
      heroUnit={distance?.unit}
      heroSubvalue={distanceSub ? `(${distanceSub})` : undefined}
      secondary={[
        { label: t('workbench.shrinkShort'), value: shrink?.value, unit: shrink?.unit, accent: true },
        { label: t('workbench.multShort'), value: result ? `×${result.multiplier.toFixed(1)}` : undefined, accent: false },
      ]}
      feasibility={feasibility}
      isPro={access === 'unlocked'}
      unit={unit}
      onUnlockProFeasibility={() =>
        navigation.navigate('Paywall', {
          triggerSource: 'offset_feasibility',
          intent: { kind: 'feasibility', screen: 'Offset' },
        })
      }
      marksRow={marksRow}
      rulerInches={validMarks ? validMarks.markNearEnd : calibratedDistance}
      copyText={copyText}
      onSaveHistory={historyEntry ? () => { void saveHistory(historyEntry, 'manual'); } : null}
      toolName="offset"
      emptyHint={t('calc.enterValuesHint')}
    />
  );

  const diagram = diagramInput ? (
    <BendGuide
      input={diagramInput}
      height={208}
      toolName="offset"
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
  ) : null;

  const controls = (
    <Card style={styles.controlCard}>
      <FractionField
        label={t('calc.obstacleHeight')}
        value={heightText}
        toolName="offset"
        disableUnitSanitize
        onNext={obstacleOpen ? () => setDistanceOpenToken((n) => n + 1) : undefined}
        onChangeText={(text) => {
          noteReviewInteraction();
          setHeightText(text);
        }}
        unit={unit}
        placeholder={unit === 'metric' ? t('placeholder.mm150') : t('placeholder.inch6')}
      />

      {/* 常用高度预设 + 跨计算器高度复用 + 可选障碍距离芯片 */}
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
                  ? {
                      backgroundColor: `${c.accent}2E`,
                      borderColor: c.accent,
                    }
                  : {
                      backgroundColor: c.chipBackground,
                      borderColor: c.chipBorder,
                    },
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

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: obstacleOpen }}
          onPress={() => {
            if (obstacleOpen) {
              setObstacleOpen(false);
              setObstacleDistanceText('');
            } else {
              setObstacleOpen(true);
            }
          }}
          style={[
            styles.chip,
            styles.distChip,
            obstacleOpen
              ? {
                  backgroundColor: `${c.primary}18`,
                  borderColor: theme.scheme === 'dark' ? c.accent : c.primary,
                }
              : {
                  backgroundColor: c.chipBackground,
                  borderColor: c.chipBorder,
                },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.chipText,
              {
                color: obstacleOpen
                  ? theme.scheme === 'dark'
                    ? c.accent
                    : c.primaryText
                  : c.accentText,
                fontWeight: '700',
              },
            ]}
          >
            {obstacleOpen && obstacleDistanceText.trim()
              ? t('workbench.distChipActive', { value: obstacleDistanceText.trim() })
              : t('workbench.distChipAdd')}
          </Text>
        </Pressable>
      </View>

      {obstacleOpen ? (
        <View style={{ marginTop: 2 }}>
          <FractionField
            label={t('offset.obstacleDistanceLabel')}
            value={obstacleDistanceText}
            toolName="offset"
            disableUnitSanitize
            openRequestToken={distanceOpenToken}
            onChangeText={(text) => {
              noteReviewInteraction();
              setObstacleDistanceText(text);
            }}
            unit={unit}
            placeholder={unit === 'metric' ? '900' : '36"'}
          />
        </View>
      ) : null}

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
      activeRoute="Offset"
      title={t('home.tool.offset.name')}
      telemetry={telemetry}
      warnings={warnings.length > 0 ? <WarningBar warnings={warnings} /> : undefined}
      diagram={diagram}
      controls={controls}
      extra={activeSignature ? <PostCalcCtaCard pageSlug="Offset" /> : undefined}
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
    gap: 5,
    alignItems: 'center',
  },
  chip: {
    minHeight: 33,
    paddingHorizontal: 9,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  distChip: {
    marginLeft: 'auto',
    paddingHorizontal: 10,
  },
  chipText: {
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
  },
});
