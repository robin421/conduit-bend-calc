import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useI18n } from '../i18n';
import { PASSES_PER_YEAR, type PlanComparison } from '../lib/proPass';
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

  // 只有确实比连续买通行证划算时才有这两项；划线的是 12 张通行证的总价，不是买断的原价。
  const savings = comparison?.yearlySavingsPercent ?? null;
  const struckPrice = comparison?.yearlyPassPrice ?? null;

  const plans: ReadonlyArray<{
    plan: ProPlan;
    name: string;
    price: string;
    struck: string | null;
    note: string;
    deal: string | null;
  }> = [
    {
      plan: 'lifetime',
      name: t('paywall.plan.lifetime'),
      price: lifetimePrice,
      struck: struckPrice,
      note: struckPrice
        ? t('paywall.plan.forPasses', { count: PASSES_PER_YEAR })
        : comparison?.passesToMatch
          ? t('paywall.plan.lifetimeVsPasses', { count: comparison.passesToMatch })
          : t('paywall.plan.lifetimeNote'),
      deal: savings === null ? null : t('paywall.plan.save', { percent: savings }),
    },
    {
      plan: 'pass',
      name: t('paywall.plan.pass'),
      price: passPrice,
      struck: null,
      note: t('paywall.plan.passNote'),
      deal: null,
    },
  ];

  return (
    <View accessibilityRole="radiogroup" style={[styles.row, { paddingTop: 12 * textScale }]}>
      {plans.map(({ plan, name, price, struck, note, deal }) => {
        const active = plan === selected;
        return (
          <Pressable
            key={plan}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, disabled }}
            accessibilityLabel={[name, price, deal, struck ? `${struck} ${note}` : note].filter(Boolean).join(', ')}
            disabled={disabled}
            onPress={() => onSelect(plan)}
            android_ripple={{ color: c.pressFeedback }}
            style={[
              styles.card,
              deal ? styles.dealCard : null,
              {
                paddingTop: 14 * textScale,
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
              style={[styles.price, deal ? styles.dealPrice : null, { color: c.textPrimary, fontFamily: theme.fonts.sans }]}
            >
              {price}
            </Text>
            <Text style={[styles.note, { color: c.textSecondary, fontFamily: theme.fonts.sans }]}>
              {struck ? <Text style={styles.struck}>{struck}</Text> : null}
              {struck ? ` ${note}` : note}
            </Text>
            {deal ? (
              <StatusBadge large label={deal} tone="pro" style={[styles.badge, { top: -14 * textScale }]} />
            ) : null}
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
  // 有优惠的方案占得更宽，价格也更大。
  dealCard: { flex: 1.2 },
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
  price: { fontSize: 22, lineHeight: 32, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dealPrice: { fontSize: 27 },
  note: { fontSize: 12, lineHeight: 17 },
  struck: { fontSize: 14, fontWeight: '700', textDecorationLine: 'line-through' },
  // 压在上边框正中偏左，不占卡片内的高度，两张卡的内容保持对齐。
  badge: { position: 'absolute', left: 10 },
});
