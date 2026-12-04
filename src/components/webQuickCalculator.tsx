import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { calculateOffset } from '../calculators/offset/offset';
import { calculateStubUpMark } from '../calculators/geometry/geometry';
import { defaultBenderSpec } from '../calculators/geometry/benderSpecs';
import Card from './card';
import ImperialInput from './imperialInput';
import ResultGroup from './resultGroup';
import type { OffsetAngle } from '../constants';
import { useI18n } from '../i18n';
import { logAmplitudeEvent, trackAmplitudeActivationIfNeeded } from '../lib/amplitude';
import { normalizeToolName, useCalculatorAnalytics, type CalculatorSlug } from '../lib/analytics';
import { useDebouncedCalculationCompleted } from '../lib/useDebouncedCalculationCompleted';
import { useUnitSystem } from '../lib/unitStore';
import {
  formatInputValueForUnit,
  formatLength,
  formatMeasurement,
  formatTotalInchesHint,
} from '../lib/units';
import { useTheme } from '../theme';

interface Props {
  onOpenStub?: () => void;
  onOpenOffset?: () => void;
}

const STUB_PRESETS_INCHES = [6, 10, 12, 18, 24];
const OFFSET_PRESETS_INCHES = [2, 4, 6, 8, 10];
const OFFSET_ANGLES: readonly OffsetAngle[] = [10, 22.5, 30, 45, 60];

const EMT_TAKE_UPS: Record<string, { takeUp: number; radius: number }> = {
  '1/2"': { takeUp: 5, radius: 4 },
  '3/4"': { takeUp: 6, radius: 4.5 },
  '1"': { takeUp: 8, radius: 5.75 },
};

function logHomeQuickCalculation(
  bendType: CalculatorSlug,
  opts: { unitSystem: 'imperial' | 'metric'; unitMode?: 'fractional' | 'decimal' | 'metric' },
): void {
  const toolName = normalizeToolName(bendType);
  logAmplitudeEvent('calculation_completed', {
    calculator: bendType,
    tool_name: toolName,
    unit_system: opts.unitSystem,
    unit_mode: opts.unitMode,
    platform: 'web',
    page_slug: 'home',
    source: 'home_quick_calc',
  });
  trackAmplitudeActivationIfNeeded({ calculator: bendType, tool_name: toolName, page_slug: 'home' });
}

export default function WebQuickCalculator({ onOpenStub, onOpenOffset }: Props) {
  const theme = useTheme();
  const { t } = useI18n();
  const { unit } = useUnitSystem();
  const [mode, setMode] = useState<'stub' | 'offset'>('stub');
  // 默认示例值加载时就有结果；只有用户动过输入/预设/规格/角度后才算一次「计算完成」，
  // 否则每次打开首页都会虚增 calculation_completed。
  const [touched, setTouched] = useState(false);

  // Stub State
  const [stubSize, setStubSize] = useState<'1/2"' | '3/4"' | '1"'>('1/2"');
  const [stubHeightText, setStubHeightText] = useState(() => formatInputValueForUnit(12, unit));
  const [stubHeightInches, setStubHeightInches] = useState<number | null>(12);

  // Offset State
  const [offsetAngle, setOffsetAngle] = useState<OffsetAngle>(30);
  const [offsetHeightText, setOffsetHeightText] = useState(() => formatInputValueForUnit(6, unit));
  const [offsetHeightInches, setOffsetHeightInches] = useState<number | null>(6);

  const prevUnitRef = useRef(unit);
  useEffect(() => {
    if (prevUnitRef.current === unit) {
      return;
    }
    prevUnitRef.current = unit;
    if (stubHeightInches !== null && stubHeightInches > 0) {
      setStubHeightText(formatInputValueForUnit(stubHeightInches, unit));
    }
    if (offsetHeightInches !== null && offsetHeightInches > 0) {
      setOffsetHeightText(formatInputValueForUnit(offsetHeightInches, unit));
    }
  }, [unit, stubHeightInches, offsetHeightInches]);

  // Stub Calculation
  const stubSpec = useMemo(() => {
    const base = defaultBenderSpec();
    const config = EMT_TAKE_UPS[stubSize];
    return {
      ...base,
      conduit: `EMT ${stubSize}`,
      takeUp: config.takeUp,
      centerlineRadius: config.radius,
    };
  }, [stubSize]);

  const stubMark = useMemo(() => {
    if (stubHeightInches === null || stubHeightInches <= stubSpec.takeUp) {
      return null;
    }
    return calculateStubUpMark(stubHeightInches, stubSpec);
  }, [stubHeightInches, stubSpec]);

  const stubSignature = touched && stubMark !== null ? `web_stub|${stubHeightInches}|${stubSize}` : null;
  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  useCalculatorAnalytics('stub', mode === 'stub' ? stubSignature : null, { unitSystem });
  useDebouncedCalculationCompleted('stub', mode === 'stub' ? stubSignature : null, unitSystem, logHomeQuickCalculation, unit);

  // Offset Calculation
  const offsetResult = useMemo(() => {
    if (offsetHeightInches === null || offsetHeightInches <= 0) {
      return null;
    }
    return calculateOffset(offsetHeightInches, offsetAngle, stubSpec.centerlineRadius);
  }, [offsetHeightInches, offsetAngle, stubSpec.centerlineRadius]);

  const offsetSignature = touched && offsetResult ? `web_offset|${offsetHeightInches}|${offsetAngle}` : null;
  useCalculatorAnalytics('offset', mode === 'offset' ? offsetSignature : null, { unitSystem });
  useDebouncedCalculationCompleted('offset', mode === 'offset' ? offsetSignature : null, unitSystem, logHomeQuickCalculation, unit);

  const stubMarkMeasurement =
    stubMark !== null ? formatMeasurement(stubMark, unit) : undefined;

  const handlePresetStub = useCallback((inches: number) => {
    logAmplitudeEvent('web_quick_calc_mode_changed', { mode: 'stub', unit });
    setTouched(true);
    setStubHeightInches(inches);
    setStubHeightText(unit === 'metric' ? `${Math.round(inches * 25.4)}` : `${inches}`);
  }, [unit]);

  const handlePresetOffset = useCallback((inches: number) => {
    logAmplitudeEvent('web_quick_calc_mode_changed', { mode: 'offset', unit });
    setTouched(true);
    setOffsetHeightInches(inches);
    setOffsetHeightText(unit === 'metric' ? `${Math.round(inches * 25.4)}` : `${inches}`);
  }, [unit]);

  return (
    <Card style={[styles.container, { borderColor: theme.colors.border, borderWidth: 1, borderRadius: theme.radius }]}>
      {/* 模式选择 Header */}
      <View style={styles.headerRow}>
        <Text
          style={[
            styles.headerTitle,
            { color: theme.colors.textPrimary, fontSize: 18 },
          ]}
        >
          {t('webQuick.title')}
        </Text>
        <View
          style={[
            styles.modeSegmentTrack,
            {
              backgroundColor: theme.scheme === 'dark' ? theme.colors.background : '#EAF0F6',
              borderColor: theme.colors.border,
              borderRadius: theme.radius,
            },
          ]}
        >
          {(
            [
              { key: 'stub', label: t('webQuick.modeStub') },
              { key: 'offset', label: t('webQuick.modeOffset') },
            ] as const
          ).map((item) => {
            const selected = mode === item.key;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  if (item.key !== mode) {
                    logAmplitudeEvent('web_quick_calc_mode_changed', { mode: item.key, unit });
                  }
                  setMode(item.key);
                }}
                hitSlop={4}
                style={(state) => {
                  const { focused } = state as { focused?: boolean };
                  return [
                    styles.modeSegmentItem,
                    selected
                      ? {
                          backgroundColor: theme.scheme === 'dark' ? theme.colors.primary : '#FFFFFF',
                          borderColor: theme.scheme === 'dark' ? theme.colors.accent : '#C8D4E0',
                        }
                      : {
                          backgroundColor: 'transparent',
                          borderColor: 'transparent',
                        },
                    Platform.OS === 'web' && focused
                      ? ({
                          outlineStyle: 'solid',
                          outlineWidth: 2,
                          outlineColor: theme.colors.accentText,
                        } as object)
                      : null,
                  ];
                }}
              >
                <Text
                  style={{
                    color: selected ? theme.colors.textPrimary : theme.colors.textSecondary,
                    fontSize: 13,
                    fontWeight: selected ? '600' : '500',
                  }}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {mode === 'stub' ? (
        <View style={{ gap: theme.spacing.sm }}>
          {/* EMT 规格切换 */}
          <View style={styles.presetRow}>
            <Text style={[styles.subLabel, { color: theme.colors.textSecondary }]}>
              {t('webQuick.emtSize')}
            </Text>
            {(['1/2"', '3/4"', '1"'] as const).map((size) => {
              const selected = stubSize === size;
              return (
                <Pressable
                  key={size}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => { setTouched(true); setStubSize(size); }}
                  hitSlop={4}
                  style={(state) => {
                    const { hovered, focused } = state as { hovered?: boolean; focused?: boolean };
                    return [
                      styles.sizeButton,
                      {
                        borderRadius: theme.radius,
                        backgroundColor: selected
                          ? theme.colors.primary
                          : theme.colors.card,
                        borderColor: selected
                          ? theme.colors.primary
                          : Platform.OS === 'web' && hovered
                            ? theme.colors.textSecondary
                            : theme.colors.border,
                      },
                      Platform.OS === 'web' && focused
                        ? ({
                            outlineStyle: 'solid',
                            outlineWidth: 2,
                            outlineColor: selected ? theme.colors.accent : theme.colors.accentText,
                          } as object)
                        : null,
                    ];
                  }}
                >
                  <Text
                    style={{
                      color: selected ? theme.colors.onPrimary : theme.colors.textPrimary,
                      fontSize: 13,
                      fontWeight: '600',
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {size}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* 目标高度输入 */}
          <ImperialInput
            label={t('webQuick.targetHeight')}
            value={stubHeightText}
            onChangeText={(value) => { setTouched(true); setStubHeightText(value); }}
            onParsedChange={setStubHeightInches}
            unit={unit}
            placeholder={unit === 'metric' ? t('placeholder.mm300') : t('placeholder.inch12')}
          />

          {/* 常用高度预设 */}
          <View style={styles.presetRow}>
            <Text style={[styles.subLabel, { color: theme.colors.textSecondary }]}>
              {t('webQuick.presets')}
            </Text>
            {STUB_PRESETS_INCHES.map((val) => {
              const selected = stubHeightInches === val;
              return (
                <Pressable
                  key={val}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => handlePresetStub(val)}
                  hitSlop={4}
                  style={(state) => {
                    const { hovered, focused } = state as { hovered?: boolean; focused?: boolean };
                    return [
                      styles.presetTag,
                      {
                        borderRadius: theme.radius,
                        backgroundColor: selected
                          ? theme.scheme === 'dark'
                            ? theme.colors.controlAccent
                            : '#FFFBEB'
                          : theme.colors.background,
                        borderColor: selected
                          ? theme.colors.accentText
                          : Platform.OS === 'web' && hovered
                            ? theme.colors.textSecondary
                            : theme.colors.border,
                      },
                      Platform.OS === 'web' && focused
                        ? ({
                            outlineStyle: 'solid',
                            outlineWidth: 2,
                            outlineColor: theme.colors.accentText,
                          } as object)
                        : null,
                    ];
                  }}
                >
                  <Text
                    style={{
                      color: selected
                        ? theme.scheme === 'dark'
                          ? theme.colors.onControlAccent
                          : theme.colors.accentText
                        : theme.colors.textPrimary,
                      fontSize: 13,
                      fontWeight: selected ? '600' : '500',
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {unit === 'metric' ? `${Math.round(val * 25.4)}` : `${val}"`}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* 结果呈现 */}
          <ResultGroup
            hero={{
              label: t('webQuick.markLocation', { takeUp: formatLength(stubSpec.takeUp, unit) }),
              value: stubMarkMeasurement?.value,
              unit: stubMarkMeasurement?.unit,
              subvalue:
                stubMark !== null
                  ? formatTotalInchesHint(stubMark, unit) ?? undefined
                  : undefined,
            }}
            hint={
              stubMark === null
                ? t('webQuick.stubTooShort')
                : undefined
            }
          />

          {onOpenStub ? (
            <Text
              accessibilityRole="link"
              onPress={() => {
                logAmplitudeEvent('web_quick_calc_open_tool', {
                  target: 'stub',
                  source: 'web_quick_calc',
                });
                onOpenStub();
              }}
              style={[styles.fullLink, { color: theme.colors.accentText }]}
            >
              {t('webQuick.openStub')}
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={{ gap: theme.spacing.sm }}>
          {/* 角度选择 */}
          <View style={styles.presetRow}>
            <Text style={[styles.subLabel, { color: theme.colors.textSecondary }]}>
              {t('webQuick.bendAngle')}
            </Text>
            {OFFSET_ANGLES.map((ang) => {
              const selected = offsetAngle === ang;
              return (
                <Pressable
                  key={ang}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => { setTouched(true); setOffsetAngle(ang); }}
                  hitSlop={4}
                  style={(state) => {
                    const { hovered, focused } = state as { hovered?: boolean; focused?: boolean };
                    return [
                      styles.presetTag,
                      {
                        borderRadius: theme.radius,
                        backgroundColor: selected
                          ? theme.scheme === 'dark'
                            ? theme.colors.controlAccent
                            : '#FFFBEB'
                          : theme.colors.background,
                        borderColor: selected
                          ? theme.colors.accentText
                          : Platform.OS === 'web' && hovered
                            ? theme.colors.textSecondary
                            : theme.colors.border,
                      },
                      Platform.OS === 'web' && focused
                        ? ({
                            outlineStyle: 'solid',
                            outlineWidth: 2,
                            outlineColor: theme.colors.accentText,
                          } as object)
                        : null,
                    ];
                  }}
                >
                  <Text
                    style={{
                      color: selected
                        ? theme.scheme === 'dark'
                          ? theme.colors.onControlAccent
                          : theme.colors.accentText
                        : theme.colors.textPrimary,
                      fontSize: 13,
                      fontWeight: selected ? '600' : '500',
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {`${ang}°`}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* 偏移高度输入 */}
          <ImperialInput
            label={t('webQuick.offsetHeight')}
            value={offsetHeightText}
            onChangeText={(value) => { setTouched(true); setOffsetHeightText(value); }}
            onParsedChange={setOffsetHeightInches}
            unit={unit}
            placeholder={unit === 'metric' ? t('placeholder.mm150') : t('placeholder.inch6')}
          />

          {/* 常用高度预设 */}
          <View style={styles.presetRow}>
            <Text style={[styles.subLabel, { color: theme.colors.textSecondary }]}>
              {t('webQuick.presets')}
            </Text>
            {OFFSET_PRESETS_INCHES.map((val) => {
              const selected = offsetHeightInches === val;
              return (
                <Pressable
                  key={val}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => handlePresetOffset(val)}
                  hitSlop={4}
                  style={(state) => {
                    const { hovered, focused } = state as { hovered?: boolean; focused?: boolean };
                    return [
                      styles.presetTag,
                      {
                        borderRadius: theme.radius,
                        backgroundColor: selected
                          ? theme.scheme === 'dark'
                            ? theme.colors.controlAccent
                            : '#FFFBEB'
                          : theme.colors.background,
                        borderColor: selected
                          ? theme.colors.accentText
                          : Platform.OS === 'web' && hovered
                            ? theme.colors.textSecondary
                            : theme.colors.border,
                      },
                      Platform.OS === 'web' && focused
                        ? ({
                            outlineStyle: 'solid',
                            outlineWidth: 2,
                            outlineColor: theme.colors.accentText,
                          } as object)
                        : null,
                    ];
                  }}
                >
                  <Text
                    style={{
                      color: selected
                        ? theme.scheme === 'dark'
                          ? theme.colors.onControlAccent
                          : theme.colors.accentText
                        : theme.colors.textPrimary,
                      fontSize: 13,
                      fontWeight: selected ? '600' : '500',
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {unit === 'metric' ? `${Math.round(val * 25.4)}` : `${val}"`}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* 结果呈现 */}
          <ResultGroup
            hero={{
              label: t('webQuick.distance'),
              value: offsetResult
                ? formatLength(offsetResult.distanceBetweenBends, unit)
                : undefined,
              subvalue: offsetResult
                ? formatTotalInchesHint(offsetResult.distanceBetweenBends, unit) ?? undefined
                : undefined,
            }}
            rows={[
              {
                label: t('webQuick.shrink'),
                value: offsetResult
                  ? formatLength(offsetResult.shrink, unit)
                  : undefined,
              },
            ]}
            hint={
              offsetResult === null
                ? t('webQuick.offsetEmpty')
                : undefined
            }
          />

          {onOpenOffset ? (
            <Text
              accessibilityRole="link"
              onPress={() => {
                logAmplitudeEvent('web_quick_calc_open_tool', {
                  target: 'offset',
                  source: 'web_quick_calc',
                });
                onOpenOffset();
              }}
              style={[styles.fullLink, { color: theme.colors.accentText }]}
            >
              {t('webQuick.openOffset')}
            </Text>
          ) : null}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    borderRadius: 8,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  headerTitle: {
    fontWeight: '700',
  },
  modeSegmentTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
    padding: 3,
    borderWidth: 1,
  },
  modeSegmentItem: {
    minWidth: 74,
    height: '100%',
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: '500',
    marginRight: 4,
  },
  sizeButton: {
    minWidth: 50,
    height: 36,
    paddingHorizontal: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetTag: {
    minWidth: 42,
    height: 34,
    paddingHorizontal: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullLink: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
    paddingVertical: 10,
    minHeight: 44,
  },
});
