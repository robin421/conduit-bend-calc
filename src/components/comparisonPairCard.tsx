import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { useTheme } from '../theme';
import StatusBadge from './statusBadge';

interface ComparisonPairCardProps {
  beforeLabel: string;
  beforeValue: string;
  afterLabel: string;
  afterValue: string;
  /** 可选顶部标题 + 右侧偏差角标（如 +1/4"） */
  title?: string;
  deltaBadge?: string;
  /** 可选底部对比行（如 Stub mark: 11" → 10 5/8"） */
  footerLabel?: string;
  footerValue?: string;
  footerBadge?: string;
  /** 是否套一层 recessed 外框（默认 true；嵌入已有 Card 时可传 false） */
  framed?: boolean;
  /** 紧凑模式（用于 Paywall 首屏） */
  compact?: boolean;
  /** 底部标记条单行左右对齐，压缩纵向高度 */
  compactFooter?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * 共享「标准 vs 实测 / 免费 vs Pro」双卡对比读数块，供 Paywall 与校准向导共用。
 */
export default function ComparisonPairCard({
  beforeLabel,
  beforeValue,
  afterLabel,
  afterValue,
  title,
  deltaBadge,
  footerLabel,
  footerValue,
  footerBadge,
  framed = true,
  compact = false,
  compactFooter = false,
  style,
}: ComparisonPairCardProps) {
  const theme = useTheme();
  const c = theme.colors;

  const content = (
    <>
      {title || (deltaBadge && title) ? (
        <View style={styles.headerRow}>
          {title ? (
            <Text style={[styles.title, { color: c.textPrimary }]}>{title}</Text>
          ) : (
            <View />
          )}
          {deltaBadge && title ? <StatusBadge label={deltaBadge} tone="accent" /> : null}
        </View>
      ) : null}

      <View style={styles.pairRow}>
        <View
          style={[
            styles.box,
            compact ? styles.boxCompact : null,
            {
              backgroundColor: c.card,
              borderColor: c.border,
              borderRadius: theme.radii.control,
            },
          ]}
        >
          <View style={styles.boxLabelRow}>
            <Text numberOfLines={2} style={[styles.boxLabel, { color: c.textSecondary }]}>
              {beforeLabel}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
            style={[
              styles.boxValue,
              compact ? styles.boxValueCompact : null,
              { color: c.textSecondary, fontFamily: theme.fonts.mono },
            ]}
          >
            {beforeValue}
          </Text>
        </View>

        <View
          style={[
            styles.box,
            compact ? styles.boxCompact : null,
            {
              backgroundColor: c.resultBackground,
              borderColor: c.accent,
              borderWidth: 1.5,
              borderRadius: theme.radii.control,
            },
          ]}
        >
          <View style={styles.boxLabelRow}>
            <Text numberOfLines={2} style={[styles.boxLabel, { color: c.resultLabel, flexShrink: 1 }]}>
              {afterLabel}
            </Text>
            {deltaBadge && !title ? <StatusBadge label={deltaBadge} tone="accent" /> : null}
          </View>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
            style={[
              styles.boxValue,
              compact ? styles.boxValueCompact : null,
              styles.afterValue,
              { color: c.accent, fontFamily: theme.fonts.mono },
            ]}
          >
            {afterValue}
          </Text>
        </View>
      </View>

      {footerLabel || footerValue ? (
        <View
          style={[
            styles.footerBar,
            compactFooter ? styles.footerBarCompact : null,
            {
              backgroundColor: c.resultBackground,
              borderRadius: theme.radii.control,
              borderColor: theme.scheme === 'dark' ? c.border : 'transparent',
            },
          ]}
        >
          {compactFooter ? (
            <View style={styles.footerInline}>
              {footerLabel ? (
                <Text numberOfLines={1} style={[styles.footerLabelCompact, { color: c.resultLabel }]}>
                  {footerLabel}
                </Text>
              ) : null}
              <View style={styles.footerInlineRight}>
                {footerValue ? (
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                    style={[styles.footerValueCompact, { color: c.accent, fontFamily: theme.fonts.mono }]}
                  >
                    {footerValue}
                  </Text>
                ) : null}
                {footerBadge ? <StatusBadge label={footerBadge} tone="accent" /> : null}
              </View>
            </View>
          ) : (
            <>
              <View style={styles.footerRow}>
                {footerLabel ? (
                  <Text style={[styles.footerLabel, { color: c.resultLabel }]}>
                    {footerLabel}
                  </Text>
                ) : null}
                {footerBadge ? <StatusBadge label={footerBadge} tone="accent" /> : null}
              </View>
              {footerValue ? (
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.footerValue, { color: c.resultText, fontFamily: theme.fonts.mono }]}
                >
                  {footerValue}
                </Text>
              ) : null}
            </>
          )}
        </View>
      ) : null}
    </>
  );

  if (!framed) {
    return <View style={[styles.unframed, style]}>{content}</View>;
  }

  return (
    <View
      style={[
        styles.frame,
        {
          backgroundColor: c.background,
          borderColor: c.border,
          borderRadius: theme.radii.card,
        },
        style,
      ]}
    >
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  unframed: {
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    flexShrink: 1,
  },
  pairRow: {
    flexDirection: 'row',
    gap: 8,
  },
  box: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  boxCompact: {
    padding: 8,
    gap: 3,
  },
  boxLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  boxLabel: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '600',
  },
  boxValue: {
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  boxValueCompact: {
    fontSize: 18,
    lineHeight: 22,
  },
  afterValue: {
    fontWeight: '700',
  },
  footerBar: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 4,
  },
  footerBarCompact: {
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  footerInline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerInlineRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  footerLabelCompact: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '600',
    flexShrink: 1,
  },
  footerValueCompact: {
    fontSize: 14.5,
    lineHeight: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerLabel: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  footerValue: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
