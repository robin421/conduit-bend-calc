import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { useTheme } from '../theme';

interface StepProgressBarProps {
  current: number;
  total: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * 分段步骤进度条（用于校准向导 Step 1–4）。
 */
export default function StepProgressBar({
  current,
  total,
  style,
}: StepProgressBarProps) {
  const theme = useTheme();
  const c = theme.colors;
  const count = Math.max(1, total);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: count, now: Math.min(Math.max(1, current), count) }}
      style={[styles.row, style]}
    >
      {Array.from({ length: count }, (_, idx) => {
        const stepNum = idx + 1;
        const isDone = stepNum < current;
        const isActive = stepNum === current;
        return (
          <View
            key={stepNum}
            style={[
              styles.seg,
              {
                backgroundColor: isActive
                  ? c.accent
                  : isDone
                    ? theme.scheme === 'dark'
                      ? c.textSecondary
                      : c.primary
                    : c.surfaceElevated,
                borderColor: isActive
                  ? c.accent
                  : isDone
                    ? theme.scheme === 'dark'
                      ? c.textSecondary
                      : c.primary
                    : c.border,
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 5,
    width: '100%',
  },
  seg: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
