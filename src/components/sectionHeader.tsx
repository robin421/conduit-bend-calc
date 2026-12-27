import type { ReactNode } from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { useTheme } from '../theme';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * 全 App 统一分组标题（12pt 粗体大写 + 可选副标题），消除跨页字号突变。
 */
export default function SectionHeader({
  title,
  subtitle,
  right,
  style,
}: SectionHeaderProps) {
  const theme = useTheme();
  const c = theme.colors;

  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.topRow}>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: c.textSecondary, fontFamily: theme.fonts.mono }]}
        >
          {title}
        </Text>
        {right}
      </View>
      {subtitle ? (
        <Text style={[styles.subtitle, { color: c.textSecondary, fontFamily: theme.fonts.sans }]}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 2,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
});
