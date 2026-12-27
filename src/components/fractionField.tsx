import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useI18n } from '../i18n';
import {
  parseFieldValue,
  sanitizeInputForUnit,
  type UnitSystem,
} from '../lib/units';
import { useTheme } from '../theme';
import { isAtMinMeasurementStep, stepMeasurementText } from './fractionKeypadHelpers';
import FractionKeypadSheet from './fractionKeypadSheet';

interface FractionFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  onParsedChange?: (inches: number | null) => void;
  unit: UnitSystem;
  placeholder?: string;
  /** 角度输入模式（如 Kicked 90° 的 kick 角 1–89°） */
  angleMode?: boolean;
  /** 右侧单位提示角标，默认按 unit 自动显示 INCHES / MM / DEG */
  unitHint?: string;
  /** 所属计算器标识，透传给分数键盘用于会话结束汇总埋点 */
  toolName?: string;
  /** 外部递增此 token 以直接打开本字段键盘（用于双字段 Next 跳转） */
  openRequestToken?: number;
  /** 点击键盘 Next 时跳转下一字段 */
  onNext?: () => void;
  /** 父屏已用 useWorkbenchMemory 完成物理长度换算时，跳过截断式符号清理 */
  disableUnitSanitize?: boolean;
}

/**
 * 单框高效率工地数值输入组件（彻底告别 3 框分数地狱）：
 * - Native 端：点数值框弹自定义 1/16" 分数键盘底盘（不弹系统键盘遮挡图解）；
 * - Web 端：保留单框实体键盘直输 + 右侧 `−` / `+` 步进微调；
 * - 所有非法输入仅红框提示，永不抛异常。
 */
export default function FractionField({
  label,
  value,
  onChangeText,
  onParsedChange,
  unit,
  placeholder,
  angleMode = false,
  unitHint,
  toolName,
  openRequestToken,
  onNext,
  disableUnitSanitize = false,
}: FractionFieldProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const [keypadOpen, setKeypadOpen] = useState(false);
  const webInputRef = useRef<TextInput>(null);
  const lastOpenTokenRef = useRef(openRequestToken ?? 0);

  useEffect(() => {
    if (openRequestToken !== undefined && openRequestToken !== lastOpenTokenRef.current) {
      lastOpenTokenRef.current = openRequestToken;
      if (Platform.OS === 'web') {
        webInputRef.current?.focus();
      } else {
        setKeypadOpen(true);
      }
    }
  }, [openRequestToken]);

  // 单位切换时自动清理不匹配的旧单位符号（父组件未接管物理换算时兜底）
  const prevUnitRef = useRef(unit);
  useEffect(() => {
    if (angleMode || disableUnitSanitize) {
      prevUnitRef.current = unit;
      return;
    }
    if (prevUnitRef.current !== unit) {
      prevUnitRef.current = unit;
      const sanitized = sanitizeInputForUnit(value, unit);
      if (sanitized !== value) {
        onChangeText(sanitized);
      }
    }
  }, [angleMode, disableUnitSanitize, onChangeText, unit, value]);

  const parsed = useMemo(
    () => parseFieldValue(value, unit, angleMode),
    [angleMode, unit, value],
  );

  const isError = value.trim() !== '' && parsed === null;

  useEffect(() => {
    onParsedChange?.(parsed);
  }, [onParsedChange, parsed]);

  const resolvedUnitHint =
    unitHint ??
    (angleMode
      ? t('workbench.unitsHintDeg')
      : unit === 'metric'
        ? t('workbench.unitsHintMm')
        : t('workbench.unitsHintInches'));

  const unitSuffix = angleMode ? '°' : unit === 'metric' ? 'mm' : 'in';

  const atMin = isAtMinMeasurementStep(value, unit, angleMode);

  const handleStep = (dir: -1 | 1) => {
    if (dir === -1 && atMin) return;
    if (angleMode) {
      const cur = Number(value.trim().replace(/°$/, '')) || 0;
      const next = Math.max(5, Math.min(85, cur + dir * 5));
      onChangeText(String(next));
      return;
    }
    onChangeText(stepMeasurementText(value, unit, dir));
  };

  const c = theme.colors;
  const borderColor = isError
    ? c.error
    : keypadOpen
      ? c.accent
      : c.chipBorder;

  return (
    <View style={styles.wrap}>
      <View style={styles.labelRow}>
        <Text numberOfLines={1} style={[styles.label, { color: c.textPrimary, fontFamily: theme.fonts.sans }]}>
          {label}
        </Text>
        <Text style={[styles.unitHint, { color: c.textSecondary, fontFamily: theme.fonts.mono }]}>
          {resolvedUnitHint}
        </Text>
      </View>

      <View style={styles.inputRow}>
        {Platform.OS === 'web' ? (
          <View
            style={[
              styles.fieldBox,
              {
                backgroundColor: c.card,
                borderColor,
                borderWidth: isError || keypadOpen ? 1.5 : 1,
              },
            ]}
          >
            <TextInput
              ref={webInputRef}
              value={value}
              onChangeText={onChangeText}
              onSubmitEditing={onNext}
              returnKeyType={onNext ? 'next' : 'done'}
              placeholder={placeholder ?? t('workbench.tapToEnter')}
              placeholderTextColor={c.textSecondary}
              keyboardType={angleMode || unit === 'decimal' ? 'decimal-pad' : 'default'}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={label}
              style={[styles.webInput, { color: c.textPrimary, fontFamily: theme.fonts.mono }]}
            />
            <Text style={[styles.suffix, { color: c.textSecondary, fontFamily: theme.fonts.mono }]}>{unitSuffix}</Text>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${value || placeholder || ''}`}
            onPress={() => setKeypadOpen(true)}
            style={({ pressed }) => [
              styles.fieldBox,
              {
                backgroundColor: c.card,
                borderColor,
                borderWidth: isError || keypadOpen ? 1.5 : 1,
                opacity: pressed ? 0.9 : 1,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.valueText,
                { color: value.trim() ? c.textPrimary : c.textSecondary, fontFamily: theme.fonts.mono },
              ]}
            >
              {value.trim() || placeholder || t('workbench.tapToEnter')}
            </Text>
            <Text style={[styles.suffix, { color: c.textSecondary, fontFamily: theme.fonts.mono }]}>{unitSuffix}</Text>
          </Pressable>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label} decrease`}
          accessibilityState={{ disabled: atMin }}
          disabled={atMin}
          onPress={() => handleStep(-1)}
          style={({ pressed }) => [
            styles.stepBtn,
            {
              backgroundColor: pressed && !atMin ? c.surfaceElevated : c.chipBackground,
              borderColor: c.chipBorder,
              opacity: atMin ? 0.35 : 1,
            },
          ]}
        >
          <Text style={[styles.stepText, { color: c.textPrimary }]}>−</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label} increase`}
          onPress={() => handleStep(1)}
          style={({ pressed }) => [
            styles.stepBtn,
            {
              backgroundColor: pressed ? c.surfaceElevated : c.chipBackground,
              borderColor: c.chipBorder,
            },
          ]}
        >
          <Text style={[styles.stepText, { color: c.textPrimary }]}>+</Text>
        </Pressable>
      </View>

      {isError ? (
        <Text style={{ color: c.error, fontSize: 11.5, marginTop: 3 }}>
          {angleMode
            ? t('kicked90.kickAngleError')
            : unit === 'metric'
              ? t('input.invalidMetric')
              : t('input.invalidImperial')}
        </Text>
      ) : null}

      {Platform.OS !== 'web' ? (
        <FractionKeypadSheet
          visible={keypadOpen}
          label={label}
          value={value}
          unit={unit}
          angleMode={angleMode}
          toolName={toolName}
          onChangeText={onChangeText}
          onNext={onNext}
          onClose={() => setKeypadOpen(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  unitHint: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fieldBox: {
    flex: 1,
    minHeight: 44,
    borderRadius: 8,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  valueText: {
    fontSize: 19,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  webInput: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    paddingVertical: 6,
    minWidth: 0,
  },
  suffix: {
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 6,
  },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    fontSize: 20,
    fontWeight: '700',
    includeFontPadding: false,
  },
});
