import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle, useWindowDimensions } from 'react-native';

import { useI18n } from '../i18n';
import { showAppToast } from '../lib/appToast';
import { copyToClipboard } from '../lib/clipboard';
import { useTheme } from '../theme';
import { formatResultUnit } from './resultGroupFormat';
import StatusBadge from './statusBadge';
import { CheckIcon, CopyIcon } from './toolIcons';

export interface ResultItem {
  label: string;
  value?: string;
  unit?: string;
  /** 可选副值对照（例如 `= 12"` 连续英寸直读），保持等宽柔和字色。 */
  subvalue?: string;
}

interface ResultGroupProps {
  hero: ResultItem;
  rows?: readonly ResultItem[];
  hint?: string;
  /** 可选一键复制文本（传入后在右上角展示复制按钮） */
  copyText?: string | null;
  toolName?: string;
  /** 可选状态徽章（如 OVER 3% / OVERFILLED） */
  statusBadge?: { label: string; tone: 'success' | 'warning' | 'danger' };
  style?: StyleProp<ViewStyle>;
}

const DIVIDER_COLOR = 'rgba(255,255,255,0.16)';

/**
 * 深蓝仪表结果容器（视觉对齐主界面 FieldTelemetryCard：10px 圆角、深色主数字转黄、可选复制按钮与状态徽章）。
 */
export default function ResultGroup({
  hero,
  rows = [],
  hint,
  copyText,
  toolName = 'calculator',
  statusBadge,
  style,
}: ResultGroupProps) {
  const theme = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const { t } = useI18n();
  const c = theme.colors;
  const heroEmpty = hero.value === undefined || hero.value === '';
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  useEffect(() => {
    setCopied(false);
  }, [copyText]);

  const handleCopy = useCallback(async () => {
    if (!copyText) return;
    const ok = await copyToClipboard(copyText, { source: 'calculator', toolName });
    if (ok) {
      setCopied(true);
      showAppToast(t('common.copied'));
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } else {
      showAppToast(t('common.copyFailed'));
    }
  }, [copyText, t, toolName]);

  const hasCopy = copyText !== undefined;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: c.resultBackground,
          borderRadius: theme.radii.card,
          borderColor: theme.scheme === 'dark' ? c.border : 'rgba(255,255,255,0.12)',
          paddingHorizontal: 14,
          paddingVertical: 12,
        },
        style,
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.heroCol}>
          <View style={styles.labelRow}>
            <Text
              style={[styles.heroLabel, { color: c.resultLabel, fontFamily: theme.fonts.mono }]}
            >
              {hero.label}
            </Text>
            {statusBadge ? (
              <StatusBadge label={statusBadge.label} tone={statusBadge.tone} />
            ) : null}
          </View>
          <View style={styles.heroRow}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
              style={[
                styles.heroValue,
                {
                  color: heroEmpty
                    ? c.resultLabel
                    : theme.scheme === 'dark'
                      ? c.accent
                      : c.resultText,
                  fontFamily: theme.fonts.mono,
                },
              ]}
            >
              {heroEmpty ? '—' : hero.value}
            </Text>
            {!heroEmpty && hero.unit ? (
              <Text style={[styles.heroUnit, { color: c.accent, fontFamily: theme.fonts.mono }]}>
                {hero.unit}
              </Text>
            ) : null}
            {!heroEmpty && hero.subvalue ? (
              <Text style={[styles.heroSub, { color: c.resultLabel, fontFamily: theme.fonts.mono }]}>
                {hero.subvalue}
              </Text>
            ) : null}
          </View>
          {heroEmpty && hint ? (
            <Text style={[styles.hint, { color: c.resultLabel, fontFamily: theme.fonts.sans }]}>{hint}</Text>
          ) : null}
        </View>

        {hasCopy ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.copy')}
            disabled={!copyText}
            onPress={() => {
              void handleCopy();
            }}
            hitSlop={8}
            style={({ pressed }) => [
              styles.copyBtn,
              { opacity: !copyText ? 0.3 : pressed ? 0.7 : 0.92 },
            ]}
          >
            {copied ? (
              <CheckIcon size={16} color={c.feasibleText} />
            ) : (
              <CopyIcon size={16} color={c.resultLabel} />
            )}
          </Pressable>
        ) : null}
      </View>

      {rows.length > 0 ? (
        width >= 520 * fontScale && rows.length === 2 && rows.every((r) => !r.subvalue) ? (
          <View style={[styles.metricsBar, styles.metricsSplitRow]}>
            {rows.map((row, index) => {
              const rowEmpty = row.value === undefined || row.value === '';
              return (
                <View
                  key={`${row.label}-${index}`}
                  style={[
                    styles.splitMetricItem,
                    index === 1 && styles.splitMetricRight,
                  ]}
                >
                  <Text
                    style={[styles.splitMetricLabel, { color: c.resultLabel, fontFamily: theme.fonts.mono }]}
                  >
                    {row.label}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.rowValue, { color: c.resultText, fontFamily: theme.fonts.mono }]}
                  >
                    {rowEmpty ? '—' : row.value}
                    {!rowEmpty && row.unit ? (
                      <Text style={{ color: c.accent }}>
                        {formatResultUnit(row.unit)}
                      </Text>
                    ) : null}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : (
          <View style={styles.metricsBar}>
            {rows.map((row, index) => {
              const rowEmpty = row.value === undefined || row.value === '';
              return (
                <View
                  key={`${row.label}-${index}`}
                  style={[
                    styles.row,
                    index > 0 ? { borderTopColor: 'rgba(255,255,255,0.08)', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, marginTop: 8 } : null,
                  ]}
                >
                  <Text style={[styles.rowLabel, { color: c.resultLabel, fontFamily: theme.fonts.sans }]}>
                    {row.label}
                  </Text>
                  <View style={styles.rowValueWrap}>
                    <Text style={[styles.rowValue, { color: c.resultText, fontFamily: theme.fonts.mono }]}>
                      {rowEmpty ? '—' : row.value}
                      {!rowEmpty && row.unit ? (
                        <Text style={{ color: c.accent }}>
                          {formatResultUnit(row.unit)}
                        </Text>
                      ) : null}
                    </Text>
                    {!rowEmpty && row.subvalue ? (
                      <Text style={[styles.rowSub, { color: c.resultLabel, fontFamily: theme.fonts.mono }]}>
                        {row.subvalue}
                      </Text>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderWidth: 1,
    overflow: 'hidden',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroCol: {
    flex: 1,
    minWidth: 0,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  heroLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: 4,
  },
  heroValue: {
    fontSize: 34,
    lineHeight: 38,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
    flexShrink: 1,
  },
  heroUnit: {
    fontSize: 16,
    fontWeight: '700',
    marginLeft: 4,
    marginBottom: 4,
    includeFontPadding: false,
  },
  heroSub: {
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    marginLeft: 8,
    marginBottom: 4,
    includeFontPadding: false,
  },
  hint: {
    fontSize: 12.5,
    marginTop: 4,
  },
  copyBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    flexShrink: 0,
  },
  metricsBar: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: DIVIDER_COLOR,
  },
  metricsSplitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  splitMetricItem: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  splitMetricRight: {
    justifyContent: 'flex-end',
  },
  splitMetricLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rowLabel: {
    fontSize: 12.5,
    flexShrink: 1,
  },
  rowValueWrap: {
    alignItems: 'flex-end',
    gap: 2,
  },
  rowValue: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  rowSub: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
});
