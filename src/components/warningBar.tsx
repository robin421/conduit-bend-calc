import { StyleSheet, Text, View } from 'react-native';

import type { LayoutWarning } from '../calculators/geometry/geometry';
import { useTheme } from '../theme';
import { AlertTriangleIcon, ErrorCircleIcon, InfoCircleIcon } from './toolIcons';

interface WarningBarProps {
  warnings: readonly LayoutWarning[];
}

/**
 * 不可行弯 / min stub / NEC 预警条（使用 SVG 矢量图标，替换系统 emoji）。
 */
export default function WarningBar({ warnings }: WarningBarProps) {
  const theme = useTheme();

  if (warnings.length === 0) {
    return null;
  }

  const severityColor = (level: LayoutWarning['level']): string => {
    switch (level) {
      case 'error':
        return theme.colors.error;
      case 'warning':
        return theme.scheme === 'dark' ? theme.colors.accent : '#D97706';
      case 'info':
        return theme.colors.textSecondary;
    }
  };

  return (
    <View style={[styles.container, { gap: theme.spacing.sm }]}>
      {warnings.map((warning, index) => {
        const color = severityColor(warning.level);
        return (
          <View
            key={`${warning.level}-${index}`}
            style={[
              styles.bar,
              {
                borderLeftColor: color,
                borderTopColor: `${color}33`,
                borderRightColor: `${color}33`,
                borderBottomColor: `${color}33`,
                backgroundColor: `${color}1A`,
                borderRadius: theme.radii.control,
              },
            ]}
            accessibilityRole="alert"
          >
            <View style={styles.iconWrap}>
              {warning.level === 'error' ? (
                <ErrorCircleIcon size={17} color={color} />
              ) : warning.level === 'warning' ? (
                <AlertTriangleIcon size={17} color={color} />
              ) : (
                <InfoCircleIcon size={17} color={color} />
              )}
            </View>
            <Text
              style={[
                styles.message,
                {
                  color:
                    warning.level === 'warning'
                      ? theme.colors.textPrimary
                      : color,
                },
              ]}
            >
              {warning.message}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderLeftWidth: 4,
    borderTopWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 9,
    overflow: 'hidden',
  },
  iconWrap: {
    marginTop: 1.5,
    flexShrink: 0,
  },
  message: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 20,
  },
});
