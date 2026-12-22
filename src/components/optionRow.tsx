import { StyleSheet, Text, View } from 'react-native';

import BigButton from './bigButton';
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
}

/** 一组单选按钮（材质、相数、管型、管径…），复用 BigButton 的 selection 样式。 */
export default function OptionRow<T extends string | number>({ label, options, value, onChange, format, perRow = 4, dense: denseProp }: OptionRowProps<T>) {
  const theme = useTheme();
  const columns = Math.min(perRow, options.length);
  const basis = `${100 / columns}%` as const;
  // 每行 5 个及以上时按钮约 52–66dp 宽，默认 16dp 左右内边距会把 "250"、"4/0" 挤成两行
  const dense = denseProp ?? columns >= 5;
  return (
    <View style={{ gap: theme.spacing.xs }}>
      <Text style={{ color: theme.colors.textSecondary, fontSize: theme.fontSize.secondary }}>{label}</Text>
      <View style={[styles.wrap, { marginHorizontal: -theme.spacing.xs / 2 }]}>
        {options.map((o) => (
          <View key={String(o)} style={{ width: basis, padding: theme.spacing.xs / 2 }}>
            <BigButton
              title={format ? format(o) : String(o)}
              variant="option"
              size="selection"
              selected={o === value}
              dense={dense}
              onPress={() => onChange(o)}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
