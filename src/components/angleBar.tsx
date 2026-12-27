import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { FeasibilityStatus } from '../calculators/feasibility/feasibility';
import { OFFSET_ANGLES, type OffsetAngle } from '../constants';
import { useI18n } from '../i18n';
import { useTheme } from '../theme';

interface AngleBarProps {
  value: OffsetAngle;
  onChange: (angle: OffsetAngle) => void;
  /** 每个角度预计算的可行性状态：tight 显琥珀点、impossible 显红点（借鉴 QuickBend QuickCheck） */
  feasibilityByAngle?: Partial<Record<OffsetAngle, FeasibilityStatus>>;
  angles?: readonly OffsetAngle[];
  label?: string;
}

/**
 * 单行 6 键紧凑角度选择条（46pt 高，相比旧版两行 140pt 巨砖块直省 94pt 纵向空间）：
 * 选中态使用品牌安全黄 + 深蓝字，右上角集成可行性预警圆点。
 */
export default function AngleBar({
  value,
  onChange,
  feasibilityByAngle,
  angles = OFFSET_ANGLES,
  label,
}: AngleBarProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const c = theme.colors;

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: c.textPrimary, fontFamily: theme.fonts.sans }]}>
        {label ?? t('calc.bendAngle')}
      </Text>
      <View style={styles.row}>
        {angles.map((angle) => {
          const selected = value === angle;
          const status = feasibilityByAngle?.[angle];
          const dotColor =
            status === 'impossible'
              ? c.error
              : status === 'tight'
                ? '#F59E0B'
                : null;
          return (
            <Pressable
              key={angle}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${angle}°${status && status !== 'feasible' ? ` (${status})` : ''}`}
              onPress={() => onChange(angle)}
              style={({ pressed }) => [
                styles.btn,
                selected
                  ? {
                      backgroundColor: c.controlAccent,
                      borderColor: c.controlAccent,
                    }
                  : {
                      backgroundColor: c.chipBackground,
                      borderColor: c.chipBorder,
                    },
                // 选中后不再叠加变暗，否则会先暗一下再亮起来。
                pressed && !selected ? { opacity: 0.85 } : null,
              ]}
            >
              {dotColor ? (
                <View style={[styles.dot, { backgroundColor: dotColor }]} />
              ) : null}
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={[
                  styles.btnText,
                  {
                    color: selected ? c.onControlAccent : c.textPrimary,
                    fontFamily: theme.fonts.mono,
                    fontWeight: selected ? '700' : '600',
                  },
                ]}
              >
                {`${angle}°`}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 5,
  },
  row: {
    flexDirection: 'row',
    gap: 5,
  },
  btn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    position: 'relative',
  },
  btnText: {
    fontSize: 13.5,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  dot: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
