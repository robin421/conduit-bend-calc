import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { useTheme } from '../theme';

export type StatusBadgeTone =
  | 'pro'
  | 'accent'
  | 'neutral'
  | 'success'
  | 'warning'
  | 'danger';

interface StatusBadgeProps {
  label: string;
  tone?: StatusBadgeTone;
  /** 付费页的省钱标签用大号，其余地方保持小号。 */
  large?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * 全 App 统一语义状态徽章（圆角 4px，消除散落的 4/8/999 圆角与 5 套配色写法）。
 */
export default function StatusBadge({
  label,
  tone = 'neutral',
  large = false,
  style,
}: StatusBadgeProps) {
  const theme = useTheme();
  const c = theme.colors;

  const palette =
    tone === 'pro'
      ? { bg: c.primary, border: theme.scheme === 'dark' ? c.accent : c.primary, text: c.accent }
      : tone === 'accent'
        ? { bg: c.accent, border: c.accent, text: c.onAccent }
        : tone === 'success'
          ? { bg: c.feasibleBg, border: c.feasibleBorder, text: c.feasibleText }
          : tone === 'warning'
            ? { bg: c.tightBg, border: c.tightBorder, text: c.tightText }
            : tone === 'danger'
              ? { bg: c.impossibleBg, border: c.impossibleBorder, text: c.impossibleText }
              : { bg: c.surfaceElevated, border: c.border, text: c.textSecondary };

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderRadius: theme.radii.badge,
        },
        style,
      ]}
    >
      <Text
        numberOfLines={1}
        style={[styles.text, large ? styles.largeText : null, { color: palette.text, fontFamily: theme.fonts.mono }]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignSelf: 'flex-start',
    flexShrink: 0,
  },
  text: {
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  largeText: { fontSize: 13, lineHeight: 17 },
});
