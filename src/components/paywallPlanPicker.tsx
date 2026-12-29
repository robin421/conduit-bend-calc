import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useI18n } from '../i18n';
import type { PlanComparison } from '../lib/proPass';
import type { ProPlan } from '../lib/proStore';
import { useTheme } from '../theme';
import StatusBadge from './statusBadge';
import { CheckIcon } from './toolIcons';

interface PaywallPlanPickerProps {
  selected: ProPlan;
  lifetimePrice: string;
  passPrice: string;
  comparison: PlanComparison | null;
  disabled?: boolean;
  onSelect(plan: ProPlan): void;
}

/** 买断和 30 天通行证并排对比；对比的话都由商店此刻的真实价格算出来。 */
export default function PaywallPlanPicker({
  selected,
  lifetimePrice,
  passPrice,
  comparison,
  disabled = false,
  onSelect,
}: PaywallPlanPickerProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const c = theme.colors;
  // 徽章会随系统字体变高，上方留白要一起放大，否则会压住方案名。
  const textScale = Math.max(1, useWindowDimensions().fontScale);

  const plans: ReadonlyArray<{ plan: ProPlan; name: string; price: string; note: string; best: boolean }> = [
    {
      plan: 'lifetime',
      name: t('paywall.plan.lifetime'),
      price: lifetimePrice,
      note: comparison?.passesToMatch
        ? t('paywall.plan.lifetimeVsPasses', { count: comparison.passesToMatch })
        : t('paywall.plan.lifetimeNote'),
      // 只有确实比连续买通行证划算时才标。
      best: comparison?.yearlySavingsPercent != null,
    },
    { plan: 'pass', name: t('paywall.plan.pass'), price: passPrice, note: t('paywall.plan.passNote'), best: false },
  ];

  return (
    <View accessibilityRole="radiogroup" style={[styles.row, { paddingTop: 8 * textScale }]}>
      {plans.map(({ plan, name, price, note, best }) => {
        const active = plan === selected;
        return (
          <Pressable
            key={plan}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, disabled }}
            accessibilityLabel={[name, price, best ? t('paywall.plan.best') : null, note].filter(Boolean).join(', ')}
            disabled={disabled}
            onPress={() => onSelect(plan)}
            android_ripple={{ color: c.pressFeedback }}
            style={[
              styles.card,
              {
                paddingTop: 12 * textScale,
                borderRadius: theme.radii.card,
                borderColor: active ? c.accent : c.border,
                backgroundColor: active ? c.selection : c.card,
              },
            ]}
          >
            <View style={styles.nameRow}>
              <Text
                numberOfLines={1}
                style={[styles.name, { color: c.textPrimary, fontFamily: theme.fonts.sans }]}
              >
                {name}
              </Text>
              <View
                style={[
                  styles.radio,
                  { borderColor: active ? c.accentText : c.chipBorder, backgroundColor: active ? c.controlAccent : 'transparent' },
                ]}
              >
                {active ? <CheckIcon size={12} color={c.onControlAccent} /> : null}
              </View>
            </View>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              style={[styles.price, { color: c.textPrimary, fontFamily: theme.fonts.sans }]}
            >
              {price}
            </Text>
            <Text style={[styles.note, { color: c.textSecondary, fontFamily: theme.fonts.sans }]}>{note}</Text>
            {best ? <StatusBadge label={t('paywall.plan.best')} tone="accent" style={[styles.badge, { top: -11 * textScale }]} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  card: {
    flex: 1,
    minWidth: 0,
    borderWidth: 2,
    paddingHorizontal: 12,
    paddingBottom: 10,
    gap: 2,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  name: { fontSize: 14, lineHeight: 19, fontWeight: '600', flexShrink: 1 },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  price: { fontSize: 22, lineHeight: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
  note: { fontSize: 12, lineHeight: 16 },
  // 压在上边框正中偏左，不占卡片内的高度，两张卡的内容保持对齐。
  badge: { position: 'absolute', left: 10 },
});
