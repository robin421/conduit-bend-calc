import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useI18n } from '../i18n';
import { trackGrowthEvent } from '../lib/growth';
import { useTheme } from '../theme';
import { BenderDialIcon, ChevronDownIcon, ChevronRightIcon, CloseIcon, OffsetIcon } from './toolIcons';

interface Props {
  tool: 'offset' | 'stub';
  label: string;
  hint?: string;
  expanded?: boolean;
  onPress(): void;
  onDismiss(): void;
}

/** 普通工具入口与一次性的回访说明共用同一位置。 */
export default function BendResultAction({ tool, label, hint, expanded, onPress, onDismiss }: Props) {
  const { t } = useI18n();
  const { colors: c, radii } = useTheme();
  const reported = useRef(false);
  useEffect(() => {
    if (!hint || reported.current) return;
    reported.current = true;
    trackGrowthEvent('pro_hint_viewed', { tool_name: tool });
  }, [hint, tool]);
  const Icon = tool === 'offset' ? OffsetIcon : BenderDialIcon;
  return (
    <View style={[styles.row, { borderRadius: radii.card, borderColor: hint ? c.accent : c.border,
      backgroundColor: hint ? c.selection : c.card }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        onPress={() => {
          if (hint) trackGrowthEvent('pro_hint_tapped', { tool_name: tool });
          onPress();
        }} style={({ pressed }) => [styles.main, pressed && { backgroundColor: c.pressFeedback }]}>
        <Icon size={23} color={c.primaryText} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ color: c.primaryText, fontWeight: '600', fontSize: 14 }}>{label}</Text>
          {!!hint && <Text style={{ fontSize: 13, lineHeight: 18, color: c.textSecondary }}>{hint}</Text>}
        </View>
        {expanded === undefined ? <ChevronRightIcon color={c.primaryText} />
          : <View style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}>
              <ChevronDownIcon color={c.primaryText} />
            </View>}
      </Pressable>
      {!!hint && (
        <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel={t('paywall.closeA11y')}
          onPress={() => { trackGrowthEvent('pro_hint_dismissed', { tool_name: tool }); onDismiss(); }}>
          <CloseIcon size={19} color={c.textSecondary} />
        </Pressable>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, overflow: 'hidden' },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 12, paddingVertical: 9 },
  close: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
