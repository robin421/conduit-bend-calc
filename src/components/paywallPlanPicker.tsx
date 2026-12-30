import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useI18n } from '../i18n';
import type { ProPlan } from '../lib/proStore';
import { useTheme } from '../theme';
import { CheckIcon } from './toolIcons';

interface PaywallPlanPickerProps {
  selected: ProPlan | null;
  lifetimePrice: string | null;
  passPrice: string | null;
  disabled: boolean;
  onSelect(plan: ProPlan): void;
}

/** 价格与期限成对呈现。大字号、窄屏或只有一种商品时改为纵排。 */
export default function PaywallPlanPicker(props: PaywallPlanPickerProps) {
  const { t } = useI18n();
  const theme = useTheme();
  const c = theme.colors;
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 355 || !props.lifetimePrice || !props.passPrice;
  const plans = [
    { key: 'lifetime', name: t('paywall.plan.lifetime'), price: props.lifetimePrice, note: t('paywall.plan.lifetimeNote') },
    { key: 'pass', name: t('paywall.plan.pass'), price: props.passPrice, note: t('paywall.plan.passNote') },
  ] as const;
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: stacked ? 'column' : 'row', gap: 10 }}>
      {plans.map(({ key, name, price, note }) => {
        if (!price) return null;
        const active = props.selected === key;
        return (
          <Pressable key={key} accessibilityRole="radio"
            accessibilityState={{ checked: active, disabled: props.disabled }}
            accessibilityLabel={[name, price, note].join(', ')}
            disabled={props.disabled} onPress={() => props.onSelect(key)}
            android_ripple={{ color: c.pressFeedback }}
            style={[styles.card, !stacked && { flex: 1 }, {
              borderRadius: theme.radii.card,
              borderColor: active ? c.accent : c.border,
              backgroundColor: active ? c.selection : c.card,
            }]}>
            <View style={styles.top}>
              <Text style={[styles.name, { color: c.textPrimary }]}>{name}</Text>
              <View style={[styles.radio, {
                backgroundColor: active ? c.controlAccent : 'transparent',
                borderColor: active ? c.controlAccent : c.textSecondary,
              }]}>
                {active && <CheckIcon size={13} color={c.onControlAccent} />}
              </View>
            </View>
            <Text style={[styles.price, { color: c.textPrimary }]}>{price}</Text>
            <Text style={[styles.note, { color: c.textSecondary }]}>{note}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { minWidth: 0, borderWidth: 2, padding: 13, gap: 4 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  name: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  radio: { width: 19, height: 19, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  price: { fontSize: 25, fontWeight: '700', fontVariant: ['tabular-nums'] },
  note: { fontSize: 12.5, lineHeight: 18 },
});
