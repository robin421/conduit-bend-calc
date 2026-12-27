import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useI18n } from '../i18n';
import { normalizeToolName } from '../lib/analytics';
import { trackGrowthEvent } from '../lib/growth';
import { useReviewModalGuard } from '../lib/inAppReview';
import { useReduceMotion } from '../lib/useReduceMotion';
import type { UnitSystem } from '../lib/units';
import { useTheme } from '../theme';
import {
  EIGHTHS_CHIPS,
  ODD_SIXTEENTHS_CHIPS,
  appendFractionDigit,
  backspaceFractionDraft,
  fractionDraftToText,
  normalizeKeypadRawInit,
  nudgeFractionDraft,
  parseToFractionDraft,
  type FractionDraft,
} from './fractionKeypadHelpers';
import { BackspaceIcon, CloseIcon } from './toolIcons';

interface FractionKeypadSheetProps {
  visible: boolean;
  label: string;
  value: string;
  unit: UnitSystem;
  /** 角度输入模式（如 Kicked 90° 的 kick 角） */
  angleMode?: boolean;
  /** 所属计算器标识（用于会话结束一次性汇总埋点） */
  toolName?: string;
  onChangeText: (next: string) => void;
  /** 双输入计算器上的"下一字段"回调 */
  onNext?: () => void;
  onClose: () => void;
}

const DIGIT_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
] as const;

/**
 * 内置自定义大按键数字 & 1/16" 分数键盘底盘（对照 Stitch 3-Point Saddle Keypad）：
 * - 不弹系统键盘，保持上方遥测读数与 CAD 双视图 100% 可见并实时随敲键更新；
 * - 分数模式支持 1/8..7/8 一键选 + 1/16 切换 + ±1/4" 微调，戴手套 2 下输入 `4-3/8"`。
 */
export default function FractionKeypadSheet({
  visible,
  label,
  value,
  unit,
  angleMode = false,
  toolName,
  onChangeText,
  onNext,
  onClose,
}: FractionKeypadSheetProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const reduceMotion = useReduceMotion();
  useReviewModalGuard(visible);
  const [mounted, setMounted] = useState(visible);
  const backdropOpacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const sheetTranslateY = useRef(new Animated.Value(visible ? 0 : 340)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (reduceMotion) {
        backdropOpacity.setValue(1);
        sheetTranslateY.setValue(0);
        return;
      }
      backdropOpacity.setValue(0);
      sheetTranslateY.setValue(340);
      const anim = Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 150,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: 0,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);
      anim.start();
      return () => anim.stop();
    }

    if (!mounted) return;
    if (reduceMotion) {
      backdropOpacity.setValue(0);
      sheetTranslateY.setValue(340);
      setMounted(false);
      return;
    }
    const anim = Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 140,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: 340,
        duration: 150,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    anim.start(({ finished }) => {
      if (finished) setMounted(false);
    });
    return () => anim.stop();
  }, [backdropOpacity, mounted, reduceMotion, sheetTranslateY, visible]);

  const isFractional = !angleMode && unit === 'fractional';
  const allowDecimal = angleMode || unit === 'decimal';

  const [draft, setDraft] = useState<FractionDraft>(() => parseToFractionDraft(value));
  const [rawNum, setRawNum] = useState<string>(() => normalizeKeypadRawInit(value, allowDecimal));
  const [showOddSixteenths, setShowOddSixteenths] = useState(false);

  // 只在弹窗由关闭转为打开（或模式切换）时从外部 value 同步草稿，
  // 避免用户输入每个数字/切到 1/16 档位后被受控 value 回写重置。
  const wasVisibleRef = useRef(false);
  const latestValueRef = useRef(value);
  latestValueRef.current = value;

  // 会话级埋点汇总状态：仅在用户关闭键盘且发生过有效编辑时发 1 次事件，不每键上报
  const sessionStatsRef = useRef({
    edited: false,
    usedFraction: false,
    used16ths: false,
    usedNudge: false,
  });

  useEffect(() => {
    const justOpened = visible && !wasVisibleRef.current;
    wasVisibleRef.current = visible;
    if (!visible) return;
    if (justOpened) {
      sessionStatsRef.current = {
        edited: false,
        usedFraction: false,
        used16ths: false,
        usedNudge: false,
      };
    }
    const seed = latestValueRef.current;
    if (isFractional) {
      const parsed = parseToFractionDraft(seed);
      setDraft(parsed);
      setShowOddSixteenths(parsed.sixteenths % 2 === 1);
    } else {
      setRawNum(normalizeKeypadRawInit(seed, allowDecimal));
    }
  }, [visible, isFractional, allowDecimal]);

  const flushTelemetry = () => {
    const s = sessionStatsRef.current;
    if (s.edited) {
      const action = s.used16ths
        ? 'with_16ths'
        : s.usedFraction
          ? 'with_fraction'
          : s.usedNudge
            ? 'with_nudge'
            : 'digits_only';
      trackGrowthEvent('fraction_keypad_used', {
        ...(toolName ? { tool_name: normalizeToolName(toolName) } : {}),
        unit_mode: unit,
        action,
      });
      s.edited = false;
    }
  };

  const handleFinishClose = () => {
    flushTelemetry();
    onClose();
  };

  const handleNextPress = () => {
    flushTelemetry();
    onClose();
    onNext?.();
  };

  const emitFraction = (next: FractionDraft) => {
    sessionStatsRef.current.edited = true;
    setDraft(next);
    onChangeText(fractionDraftToText(next));
  };

  const emitRaw = (next: string) => {
    sessionStatsRef.current.edited = true;
    setRawNum(next);
    onChangeText(next);
  };

  const handleDigit = (digit: string) => {
    if (isFractional) {
      emitFraction(appendFractionDigit(draft, digit));
      return;
    }
    if (rawNum.length >= 6) return;
    if (rawNum === '0' && digit !== '.') {
      emitRaw(digit);
      return;
    }
    emitRaw(`${rawNum}${digit}`);
  };

  const handleDot = () => {
    if (!allowDecimal || rawNum.includes('.')) return;
    emitRaw(rawNum === '' ? '0.' : `${rawNum}.`);
  };

  const handleBackspace = () => {
    if (isFractional) {
      emitFraction(backspaceFractionDraft(draft));
      return;
    }
    emitRaw(rawNum.slice(0, -1));
  };

  const handleClear = () => {
    if (isFractional) {
      emitFraction({ whole: '', sixteenths: 0 });
      return;
    }
    emitRaw('');
  };

  const handleNudge = (delta: -1 | 1) => {
    sessionStatsRef.current.usedNudge = true;
    if (isFractional) {
      emitFraction(nudgeFractionDraft(draft, delta * 4)); // ±1/4"
      return;
    }
    const cur = Number(rawNum) || 0;
    const step = angleMode ? 5 : unit === 'metric' ? 10 : 0.5;
    const maxVal = angleMode ? 85 : 99999;
    const next = Math.max(0, Math.min(maxVal, Math.round((cur + delta * step) * 100) / 100));
    emitRaw(next > 0 ? String(next) : '');
  };

  const displayText = isFractional
    ? fractionDraftToText(draft)
    : rawNum
      ? angleMode
        ? `${rawNum}°`
        : unit === 'metric'
          ? `${rawNum} mm`
          : `${rawNum}"`
      : '';

  const c = theme.colors;
  const chips = showOddSixteenths ? ODD_SIXTEENTHS_CHIPS : EIGHTHS_CHIPS;

  if (!mounted) return null;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={handleFinishClose}
      statusBarTranslucent
    >
      <View style={styles.root}>
        {/* 上半区域透明遮罩：保证用户能实时看见上方读数卡与双视图 CAD 图解 */}
        <Animated.View
          pointerEvents="none"
          style={[styles.topBackdrop, { opacity: backdropOpacity }]}
        />
        <Pressable style={styles.topTapDismiss} onPress={handleFinishClose} />

        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: c.card,
              borderTopColor: c.border,
              transform: [{ translateY: sheetTranslateY }],
            },
          ]}
        >
          {/* 活跃字段回显头 + 清空 + Done */}
          <View style={styles.headerRow}>
            <View style={styles.valueWrap}>
              <Text
                numberOfLines={1}
                style={[styles.fieldLabel, { color: c.textSecondary, fontFamily: theme.fonts.mono }]}
              >
                {label.toUpperCase()}
              </Text>
              <View style={styles.cursorRow}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.bigValue,
                    { color: displayText ? c.textPrimary : c.textSecondary, fontFamily: theme.fonts.mono },
                  ]}
                >
                  {displayText || t('keypad.placeholder')}
                </Text>
                <View style={[styles.cursorBar, { backgroundColor: c.accent }]} />
              </View>
            </View>
            <View style={styles.headerBtns}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('keypad.clear')}
                onPress={handleClear}
                style={({ pressed }) => [
                  styles.clearBtn,
                  {
                    backgroundColor: c.chipBackground,
                    borderColor: c.chipBorder,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <CloseIcon size={18} color={c.textPrimary} />
              </Pressable>
              {onNext ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={handleNextPress}
                  style={({ pressed }) => [
                    styles.nextBtn,
                    {
                      backgroundColor: c.surfaceElevated,
                      borderColor: c.chipBorder,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: c.accentText,
                      fontSize: 14,
                      fontWeight: '700',
                    }}
                  >
                    {t('keypad.next')}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={handleFinishClose}
                style={({ pressed }) => [
                  styles.doneBtn,
                  {
                    backgroundColor:
                      theme.scheme === 'dark' ? c.controlAccent : c.primary,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  style={{
                    color:
                      theme.scheme === 'dark' ? c.onControlAccent : c.onPrimary,
                    fontSize: 15,
                    fontWeight: '700',
                  }}
                >
                  {t('keypad.done')}
                </Text>
              </Pressable>
            </View>
          </View>

          {/* 1/16" 分数快选条（仅分数英寸模式） */}
          {isFractional ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.fractionStrip}
            >
              {chips.map((chip) => {
                const selected = draft.sixteenths === chip.sixteenths;
                return (
                  <Pressable
                    key={chip.label}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      sessionStatsRef.current.usedFraction = true;
                      if (chip.sixteenths % 2 === 1) {
                        sessionStatsRef.current.used16ths = true;
                      }
                      emitFraction({
                        ...draft,
                        sixteenths: selected ? 0 : chip.sixteenths,
                      });
                    }}
                    style={[
                      styles.fracChip,
                      selected
                        ? {
                            backgroundColor: c.controlAccent,
                            borderColor: c.controlAccent,
                          }
                        : {
                            backgroundColor: c.chipBackground,
                            borderColor: c.chipBorder,
                          },
                    ]}
                  >
                    <Text
                      style={{
                        color: selected ? c.onControlAccent : c.textPrimary,
                        fontSize: 13.5,
                        fontWeight: '700',
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {chip.label}
                    </Text>
                  </Pressable>
                );
              })}
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowOddSixteenths((v) => !v)}
                style={[
                  styles.fracChip,
                  {
                    backgroundColor: c.surfaceElevated,
                    borderColor: c.accentText,
                  },
                ]}
              >
                <Text
                  style={{
                    color: c.accentText,
                    fontSize: 12.5,
                    fontWeight: '700',
                  }}
                >
                  {showOddSixteenths
                    ? t('keypad.eighthsToggle')
                    : t('keypad.sixteenthsToggle')}
                </Text>
              </Pressable>
            </ScrollView>
          ) : null}

          {/* 4x3 超大触控数字键盘 */}
          <View style={styles.grid}>
            {DIGIT_ROWS.map((row, rIdx) => (
              <View key={rIdx} style={styles.row}>
                {row.map((d) => (
                  <Pressable
                    key={d}
                    accessibilityRole="button"
                    onPress={() => handleDigit(d)}
                    style={({ pressed }) => [
                      styles.key,
                      {
                        backgroundColor: pressed ? c.surfaceElevated : c.chipBackground,
                        borderColor: c.chipBorder,
                      },
                    ]}
                  >
                    <Text style={[styles.keyText, { color: c.textPrimary }]}>{d}</Text>
                  </Pressable>
                ))}
              </View>
            ))}

            {/* 末行：左为步进或小数点，中为 0，右为退格 */}
            <View style={styles.row}>
              {isFractional ? (
                <View style={styles.nudgePair}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => handleNudge(-1)}
                    style={({ pressed }) => [
                      styles.nudgeKey,
                      {
                        backgroundColor: pressed ? c.surfaceElevated : c.chipBackground,
                        borderColor: c.chipBorder,
                      },
                    ]}
                  >
                    <Text style={[styles.nudgeText, { color: c.textPrimary }]}>−¼</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => handleNudge(1)}
                    style={({ pressed }) => [
                      styles.nudgeKey,
                      {
                        backgroundColor: pressed ? c.surfaceElevated : c.chipBackground,
                        borderColor: c.chipBorder,
                      },
                    ]}
                  >
                    <Text style={[styles.nudgeText, { color: c.textPrimary }]}>+¼</Text>
                  </Pressable>
                </View>
              ) : allowDecimal ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={handleDot}
                  style={({ pressed }) => [
                    styles.key,
                    {
                      backgroundColor: pressed ? c.surfaceElevated : c.chipBackground,
                      borderColor: c.chipBorder,
                    },
                  ]}
                >
                  <Text style={[styles.keyText, { color: c.textPrimary, fontFamily: theme.fonts.mono }]}>.</Text>
                </Pressable>
              ) : (
                <View style={styles.nudgePair}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => handleNudge(-1)}
                    style={({ pressed }) => [
                      styles.nudgeKey,
                      {
                        backgroundColor: pressed ? c.surfaceElevated : c.chipBackground,
                        borderColor: c.chipBorder,
                      },
                    ]}
                  >
                    <Text style={[styles.nudgeText, { color: c.textPrimary, fontFamily: theme.fonts.mono }]}>−10</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => handleNudge(1)}
                    style={({ pressed }) => [
                      styles.nudgeKey,
                      {
                        backgroundColor: pressed ? c.surfaceElevated : c.chipBackground,
                        borderColor: c.chipBorder,
                      },
                    ]}
                  >
                    <Text style={[styles.nudgeText, { color: c.textPrimary, fontFamily: theme.fonts.mono }]}>+10</Text>
                  </Pressable>
                </View>
              )}

              <Pressable
                accessibilityRole="button"
                onPress={() => handleDigit('0')}
                style={({ pressed }) => [
                  styles.key,
                  {
                    backgroundColor: pressed ? c.surfaceElevated : c.chipBackground,
                    borderColor: c.chipBorder,
                  },
                ]}
              >
                <Text style={[styles.keyText, { color: c.textPrimary, fontFamily: theme.fonts.mono }]}>0</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Backspace"
                onPress={handleBackspace}
                style={({ pressed }) => [
                  styles.key,
                  {
                    backgroundColor: pressed ? c.surfaceElevated : c.chipBackground,
                    borderColor: c.chipBorder,
                  },
                ]}
              >
                <BackspaceIcon size={20} color={c.textPrimary} />
              </Pressable>
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  topBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(8, 15, 26, 0.22)',
  },
  topTapDismiss: {
    flex: 1,
  },
  sheet: {
    borderTopWidth: 1.5,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 26 : 14,
    gap: 10,
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  valueWrap: {
    flex: 1,
    minWidth: 0,
  },
  fieldLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  cursorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 2,
  },
  bigValue: {
    fontSize: 26,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  cursorBar: {
    width: 2.5,
    height: 24,
    borderRadius: 1.5,
  },
  headerBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  clearBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtn: {
    minWidth: 74,
    height: 40,
    borderRadius: 8,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextBtn: {
    minWidth: 58,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fractionStrip: {
    gap: 6,
    paddingVertical: 2,
  },
  fracChip: {
    minWidth: 44,
    height: 36,
    paddingHorizontal: 9,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    gap: 7,
  },
  row: {
    flexDirection: 'row',
    gap: 7,
  },
  key: {
    flex: 1,
    height: 48,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontSize: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  nudgePair: {
    flex: 1,
    flexDirection: 'row',
    gap: 5,
  },
  nudgeKey: {
    flex: 1,
    height: 48,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nudgeText: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
