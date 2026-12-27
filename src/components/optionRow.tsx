import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../theme';

interface OptionRowProps<T extends string | number> {
  label: string;
  options: readonly T[];
  value: T | null;
  onChange: (next: T) => void;
  /** 选项显示文案（缺省为 String(option)） */
  format?: (option: T) => string;
  /** 每行最多几个（超过换行），缺省 4 */
  perRow?: number;
  /** 强制密集单行（短标签的 4 列行，如 EMT/IMC/Rigid/PVC）；缺省时每行 ≥5 个自动启用 */
  dense?: boolean;
  /** 右侧可选大写单位/提示角标（对齐 FractionField / AngleBar） */
  unitHint?: string;
}

/**
 * 一组单选紧凑芯片（对齐主界面 AngleBar：44dp 高、7px 圆角、安全黄选中 + 深蓝粗体字），
 * 替代旧版 64pt 巨型砖块，保持向后兼容。
 */
export default function OptionRow<T extends string | number>({
  label,
  options,
  value,
  onChange,
  format,
  perRow = 4,
  dense: denseProp,
  unitHint,
}: OptionRowProps<T>) {
  const theme = useTheme();
  const c = theme.colors;
  const columns = Math.min(perRow, options.length);
  const basis = `${100 / columns}%` as const;
  const dense = denseProp ?? columns >= 5;

  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <Text numberOfLines={1} style={[styles.label, { color: c.textPrimary, fontFamily: theme.fonts.sans }]}>
          {label}
        </Text>
        {unitHint ? (
          <Text style={[styles.unitHint, { color: c.textSecondary, fontFamily: theme.fonts.mono }]}>
            {unitHint}
          </Text>
        ) : null}
      </View>
      <View style={styles.wrap}>
        {options.map((o) => {
          const selected = o === value;
          const title = format ? format(o) : String(o);
          return (
            <View key={String(o)} style={[styles.cell, { width: basis }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => onChange(o)}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    borderRadius: 8,
                    paddingHorizontal: dense ? 4 : 8,
                    backgroundColor: selected ? c.controlAccent : c.chipBackground,
                    borderColor: selected ? c.controlAccent : c.chipBorder,
                    opacity: pressed && !selected ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  numberOfLines={dense ? 1 : 2}
                  adjustsFontSizeToFit
                  minimumFontScale={dense ? 0.76 : 0.84}
                  style={[
                    styles.chipText,
                    {
                      color: selected ? c.onControlAccent : c.textPrimary,
                      fontFamily: theme.fonts.sans,
                      fontSize: dense ? 13 : 13.5,
                      fontWeight: selected ? '700' : '500',
                    },
                  ]}
                >
                  {title}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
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
    marginBottom: 5,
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
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -2.5,
  },
  cell: {
    padding: 2.5,
  },
  chip: {
    minHeight: 40,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
});
