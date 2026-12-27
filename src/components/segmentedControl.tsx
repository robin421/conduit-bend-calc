import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { useTheme } from '../theme';

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: string;
  accessibilityLabel?: string;
}

interface SegmentedControlProps<T extends string | number> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  compact?: boolean;
  /** 行内紧凑样式（对齐 Stitch 设置页 Units / Language：#0F151D 凹槽轨道 + 内容自适应宽度） */
  inline?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * 全 App 统一分段控制器（Units / Language / Paywall 场景 / BenderQuickSheet 材质共用）：
 * 深色模式下使用 #0F151D 凹槽轨道（比 #18212C 卡片压暗一档）+ 1px #233041 细线 + 安全黄滑块。
 */
export default function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  compact = false,
  inline = false,
  style,
}: SegmentedControlProps<T>) {
  const theme = useTheme();
  const c = theme.colors;
  const trackBg = theme.scheme === 'dark' ? c.background : c.surfaceElevated;

  return (
    <View
      style={[
        styles.track,
        {
          backgroundColor: trackBg,
          borderColor: c.border,
          borderRadius: inline ? 7 : theme.radii.control + 1,
          padding: inline ? 2 : 3,
          gap: inline ? 2 : 3,
        },
        inline ? styles.inlineTrack : null,
        style,
      ]}
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <Pressable
            key={String(opt.value)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={opt.accessibilityLabel ?? opt.label}
            onPress={() => onChange(opt.value)}
            style={({ pressed }) => [
              inline ? styles.inlineItem : styles.item,
              {
                minHeight: inline ? 30 : compact ? 34 : 38,
                borderRadius: inline ? 5 : 6,
                backgroundColor: selected ? c.controlAccent : 'transparent',
                opacity: pressed && !selected ? 0.8 : 1,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
              style={{
                color: selected ? c.onControlAccent : c.textSecondary,
                fontFamily: theme.fonts.sans,
                fontSize: inline ? 12 : compact ? 12.5 : 13,
                fontWeight: selected ? '700' : '500',
                fontVariant: ['tabular-nums'],
                includeFontPadding: false,
              }}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderWidth: 1,
  },
  inlineTrack: {
    flexShrink: 1,
    alignSelf: 'auto',
  },
  item: {
    flex: 1,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineItem: {
    minWidth: 40,
    paddingHorizontal: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
