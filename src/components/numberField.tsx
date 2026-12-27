import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { normalizeDecimalSeparator } from '../lib/units';
import { useTheme } from '../theme';

interface NumberFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  /** 输入框右侧单位（A、V、ft…） */
  unit?: string;
  /** 标签右侧大写提示角标（默认根据 unit 生成） */
  unitHint?: string;
  placeholder?: string;
  /** 非空时显示错误态 */
  error?: string;
  /** 只允许整数（导线根数） */
  integer?: boolean;
}

/**
 * 电工计算器紧凑仪表数字输入框（对齐主界面 FractionField：13pt 粗体标签 + 右侧大写单位角标 + 44dp 单框）。
 */
export default function NumberField({
  label,
  value,
  onChangeText,
  unit,
  unitHint,
  placeholder,
  error,
  integer,
}: NumberFieldProps) {
  const theme = useTheme();
  const c = theme.colors;
  const [focused, setFocused] = useState(false);

  const activeBorderColor = error
    ? c.error
    : focused
      ? c.accent
      : c.chipBorder;

  const resolvedHint = unitHint ?? (unit ? unit.toUpperCase() : undefined);

  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <Text
          numberOfLines={1}
          style={[
            styles.label,
            { color: focused && !error ? c.accentText : c.textPrimary, fontFamily: theme.fonts.sans },
          ]}
        >
          {label}
        </Text>
        {resolvedHint ? (
          <Text style={[styles.unitHint, { color: c.textSecondary, fontFamily: theme.fonts.mono }]}>
            {resolvedHint}
          </Text>
        ) : null}
      </View>
      <View
        style={[
          styles.box,
          {
            borderColor: activeBorderColor,
            borderWidth: error || focused ? 1.5 : 1,
            backgroundColor: c.card,
            borderRadius: theme.radii.control,
          },
        ]}
      >
        <TextInput
          value={value}
          onChangeText={(t) => {
            if (integer) {
              onChangeText(t.replace(/[^0-9]/g, ''));
              return;
            }
            const normalized = normalizeDecimalSeparator(t).replace(/[^0-9.]/g, '');
            const firstDot = normalized.indexOf('.');
            const cleaned =
              firstDot === -1
                ? normalized
                : normalized.slice(0, firstDot + 1) + normalized.slice(firstDot + 1).replace(/\./g, '');
            onChangeText(cleaned);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          selectionColor={c.selection}
          cursorColor={c.accentText}
          keyboardType={integer ? 'number-pad' : 'decimal-pad'}
          placeholder={placeholder}
          placeholderTextColor={c.textSecondary}
          accessibilityLabel={label}
          style={[styles.input, { color: c.textPrimary, fontFamily: theme.fonts.mono }]}
        />
        {unit ? (
          <Text style={[styles.suffix, { color: c.textSecondary, fontFamily: theme.fonts.mono }]}>
            {unit}
          </Text>
        ) : null}
      </View>
      {error ? (
        <Text style={[styles.errorText, { color: c.error, fontFamily: theme.fonts.sans }]}>{error}</Text>
      ) : null}
    </View>
  );
}

/** 解析数字输入：空串返回 null，非法返回 NaN。 */
export function parseNumberInput(text: string): number | null {
  const t = normalizeDecimalSeparator(text).trim();
  if (t === '') return null;
  return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : Number.NaN;
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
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
    textTransform: 'uppercase',
  },
  box: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  input: {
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
  errorText: {
    fontSize: 11.5,
    marginTop: 3,
  },
});
