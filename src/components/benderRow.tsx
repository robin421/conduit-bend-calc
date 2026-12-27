import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { displaySpecName } from '../calculators/geometry/benderSpecs';
import type { BenderSpec } from '../constants';
import { useI18n } from '../i18n';
import { useTheme } from '../theme';
import { ChevronRightIcon, WrenchIcon } from './toolIcons';

interface BenderRowProps {
  spec: BenderSpec;
  onPress: () => void;
}

/** 计算器/校准页顶部紧凑弯管机行（对齐主工作台扳手 + 矢量箭头语言）。 */
export default function BenderRow({ spec, onPress }: BenderRowProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const c = theme.colors;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('calc.benderA11y', { name: displaySpecName(spec) })}
      onPress={onPress}
      android_ripple={{ color: c.pressFeedback }}
      style={({ pressed }) => [
        styles.row,
        {
          borderRadius: theme.radii.control,
          opacity: pressed && Platform.OS !== 'android' ? 0.92 : 1,
        },
      ]}
    >
      <View style={styles.leftRow}>
        <View
          style={[
            styles.iconWrap,
            {
              backgroundColor: c.surfaceElevated,
              borderColor: c.border,
              borderRadius: theme.radii.chip,
            },
          ]}
        >
          <WrenchIcon size={14} color={c.accentText} />
        </View>
        <View style={styles.textCol}>
          <Text style={[styles.caption, { color: c.textSecondary, fontFamily: theme.fonts.sans }]}>
            {t('calc.bender')}
          </Text>
          <Text numberOfLines={1} style={[styles.name, { color: c.textPrimary, fontFamily: theme.fonts.mono }]}>
            {displaySpecName(spec)}
          </Text>
        </View>
      </View>
      <ChevronRightIcon size={16} color={c.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingVertical: 8,
    paddingHorizontal: 4,
    gap: 10,
    overflow: 'hidden',
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    minWidth: 0,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
  },
  caption: {
    fontSize: 11,
    lineHeight: 14,
  },
  name: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
