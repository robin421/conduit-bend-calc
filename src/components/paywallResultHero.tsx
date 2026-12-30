import { StyleSheet, Text, View } from 'react-native';

import { useI18n, type TranslationKey } from '../i18n';
import type { HistoryEntry } from '../lib/history';
import type { BendWorkbenchRoute } from '../lib/lastBendStore';
import { HISTORY_CALCULATOR_SCREENS } from '../lib/homeContent';
import { parseResultSummary, type ResultLabel } from '../lib/paywallResult';
import { useTheme } from '../theme';
import { BEND_TAB_META } from './bendTabOrderSheet';
import StatusBadge from './statusBadge';

const LABEL_KEYS: Record<ResultLabel, TranslationKey> = {
  m1: 'paywall.result.m1',
  m2: 'paywall.result.m2',
  spacing: 'paywall.result.spacing',
  shrink: 'paywall.result.shrink',
  span: 'paywall.result.span',
  rotation: 'paywall.result.rotation',
  mark: 'paywall.result.mark',
  gain: 'paywall.result.gain',
};

/** 首次付费页的头图：不放插画，直接放用户自己刚算出的数字，并说明它一直免费。 */
export default function PaywallResultHero({ entry, topInset }: { entry: HistoryEntry; topInset: number }) {
  const theme = useTheme();
  const { t } = useI18n();
  const c = theme.colors;
  const parts = parseResultSummary(entry.resultSummary);
  const route = HISTORY_CALCULATOR_SCREENS[entry.kind] as BendWorkbenchRoute;

  return (
    <View style={[styles.panel, { backgroundColor: c.resultBackground, paddingTop: topInset + 18 }]}>
      <View style={styles.titleRow}>
        <Text
          numberOfLines={1}
          style={[styles.title, { color: c.resultText, fontFamily: theme.fonts.sans }]}
        >
          {t('paywall.result.title', { bend: t(BEND_TAB_META[route].labelKey) })}
        </Text>
        <StatusBadge label={t('paywall.result.freeBadge')} tone="success" />
      </View>
      {parts.length > 0 ? (
        <View style={styles.values}>
          {parts.map((part) => (
            <View key={part.label} style={styles.valueCell}>
              <Text
                numberOfLines={1}
                style={[styles.valueLabel, { color: c.resultLabel, fontFamily: theme.fonts.sans }]}
              >
                {t(LABEL_KEYS[part.label])}
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
                style={[styles.value, { color: c.accent, fontFamily: theme.fonts.mono }]}
              >
                {part.value}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={[styles.fallback, { color: c.accent, fontFamily: theme.fonts.mono }]}>
          {entry.resultSummary}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingBottom: 18,
    gap: 14,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    // 右上角留给关闭按钮。
    paddingRight: 48,
  },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '600', flexShrink: 1 },
  values: { flexDirection: 'row', gap: 14 },
  valueCell: { flex: 1, minWidth: 0, gap: 2 },
  valueLabel: { fontSize: 12, lineHeight: 16 },
  value: { fontSize: 28, lineHeight: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
  fallback: { fontSize: 18, lineHeight: 26, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
