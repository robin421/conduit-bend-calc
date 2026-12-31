import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useState, type ComponentType } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import Card from '../components/card';
import SectionHeader from '../components/sectionHeader';
import TradeToolsCard from '../components/tradeToolsCard';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ConduitFillIcon,
  VoltageDropIcon,
  WireSizeIcon,
  type IconProps,
} from '../components/toolIcons';
import { OFFSET_ANGLES, OFFSET_CONSTANTS, TAKE_UP_OPTIONS } from '../constants';
import { useI18n, type TranslationKey } from '../i18n';
import { formatLength } from '../lib/units';
import { useUnitSystem } from '../lib/unitStore';
import type { NativeTopLevelParamList } from '../navigation/rootStackTypes';
import type { RootTabParamList } from '../navigation/rootTabs';
import { isWideDesktopViewport, workspaceMaxWidth } from '../seo/calculatorNav';
import { Theme, useTheme } from '../theme';

const ELECTRICAL_TOOLS: ReadonlyArray<{
  screen: 'ConduitFill' | 'VoltageDrop' | 'WireSize';
  Icon: ComponentType<IconProps>;
  nameKey: TranslationKey;
  descKey: TranslationKey;
}> = [
  {
    screen: 'ConduitFill',
    Icon: ConduitFillIcon,
    nameKey: 'home.tool.conduitFill.name',
    descKey: 'home.tool.conduitFill.desc',
  },
  {
    screen: 'VoltageDrop',
    Icon: VoltageDropIcon,
    nameKey: 'home.tool.voltageDrop.name',
    descKey: 'home.tool.voltageDrop.desc',
  },
  {
    screen: 'WireSize',
    Icon: WireSizeIcon,
    nameKey: 'home.tool.wireSize.name',
    descKey: 'home.tool.wireSize.desc',
  },
];

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const [open, setOpen] = useState(true);
  const rippleColor = theme.colors.pressFeedback;

  return (
    <Card style={styles.section}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          open
            ? t('lookup.sectionCollapseA11y', { title })
            : t('lookup.sectionExpandA11y', { title })
        }
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        android_ripple={{ color: rippleColor }}
        style={({ pressed }) => [
          styles.sectionHeader,
          {
            opacity: pressed && Platform.OS !== 'android' ? 0.96 : 1,
          },
        ]}
      >
        <Text numberOfLines={2} style={[styles.sectionTitle, { color: theme.colors.textPrimary }]}>
          {title}
        </Text>
        <View
          style={[
            styles.chevronBox,
            open ? null : { transform: [{ rotate: '-90deg' }] },
          ]}
        >
          <ChevronDownIcon size={18} color={theme.colors.textSecondary} />
        </View>
      </Pressable>
      {open && (
        <View
          style={[
            styles.sectionBody,
            { borderTopColor: theme.colors.border },
          ]}
        >
          {children}
        </View>
      )}
    </Card>
  );
}

function TableHeader({ cols, theme }: { cols: string[]; theme: Theme }) {
  return (
    <View style={[styles.row, styles.headerRow, { borderBottomColor: theme.colors.border }]}>
      {cols.map((c, i) => (
        <Text
          key={c}
          style={[
            styles.cell,
            styles.headerCell,
            { color: theme.colors.textSecondary, fontFamily: theme.fonts.mono },
            i > 0 && styles.cellRight,
          ]}
        >
          {c}
        </Text>
      ))}
    </View>
  );
}

function TableRow({
  cols,
  theme,
  last,
}: {
  cols: string[];
  theme: Theme;
  last?: boolean;
}) {
  return (
    <View
      style={[
        styles.row,
        !last && {
          borderBottomColor: theme.colors.border,
          borderBottomWidth: Platform.OS === 'android' ? 1 : StyleSheet.hairlineWidth,
        },
      ]}
    >
      {cols.map((c, i) => (
        <Text
          key={i}
          style={[
            styles.cell,
            { color: theme.colors.textPrimary, fontFamily: theme.fonts.mono },
            i === 0 && { color: theme.colors.accentText, fontWeight: '700' },
            i > 0 && styles.cellRight,
          ]}
        >
          {c}
        </Text>
      ))}
    </View>
  );
}

function formatShrink(perInch: number): string {
  // shrinkPerInch 是无量纲比值（如 30° 为 1/4），以分数展示，不带单位符号。
  const sixteenths = Math.round(perInch * 16);
  if (sixteenths === 0) return '0';
  if (sixteenths === 16) return '1';
  const g = gcd(sixteenths, 16);
  return `${sixteenths / g}/${16 / g}`;
}

function formatShrinkMetric(perInch: number): string {
  // 公制速查：每 100 mm 障碍高度的缩短量（如 30° 为 1/4 × 100 = 25 mm）。
  const mmPer100 = Math.round(perInch * 100 * 10) / 10;
  const text = Number.isInteger(mmPer100) ? String(mmPer100) : mmPer100.toFixed(1);
  return `${text} mm`;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export default function LookupScreen() {
  const theme = useTheme();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const { unit } = useUnitSystem();
  const navigation = useNavigation<NavigationProp<RootTabParamList & NativeTopLevelParamList>>();
  const isWideWeb = Platform.OS === 'web' && isWideDesktopViewport(width);
  const maxWidth = isWideWeb ? workspaceMaxWidth(width) : 720;

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      contentContainerStyle={[
        styles.content,
        { maxWidth, padding: isWideWeb ? 24 : 16 },
      ]}
    >
      {/* 电气计算器收拢入口（T2 低频离线计算） */}
      <SectionHeader
        title={t('lookup.electricalSection')}
        subtitle={t('lookup.electricalSubtitle')}
        style={{ marginBottom: 12 }}
      />
      <View style={styles.elecList}>
        {ELECTRICAL_TOOLS.map((tool) => (
          <Card
            key={tool.screen}
            accessibilityRole="button"
            onPress={() => {
              if (Platform.OS === 'web') navigation.navigate('CalcHome', { screen: tool.screen } as never);
              else navigation.navigate(tool.screen);
            }}
            style={styles.elecCard}
          >
            <View
              style={[
                styles.elecIconBox,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <tool.Icon size={18} color={theme.colors.primaryText} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: theme.colors.textPrimary, fontSize: 14.5, fontWeight: '700' }}>
                {t(tool.nameKey)}
              </Text>
              <Text
                style={{ color: theme.colors.textSecondary, fontSize: 12, marginTop: 2 }}
              >
                {t(tool.descKey)}
              </Text>
            </View>
            <ChevronRightIcon size={16} color={theme.colors.textSecondary} />
          </Card>
        ))}
      </View>

      <SectionHeader
        title={t('lookup.title')}
        subtitle={t('lookup.subtitle')}
        style={{ marginTop: 14, marginBottom: 10 }}
      />

      <View style={isWideWeb ? styles.wideGrid : undefined}>
        <View style={isWideWeb ? styles.wideCell : undefined}>
          <Section title={t('lookup.offsetSection')}>
            <TableHeader
              cols={[
                t('table.angle'),
                t('lookup.factor'),
                unit === 'metric' ? t('lookup.shrinkPer100mmShort') : t('lookup.shrinkPerInShort'),
              ]}
              theme={theme}
            />
            {OFFSET_ANGLES.map((angle, i) => {
              const c = OFFSET_CONSTANTS[angle];
              return (
                <TableRow
                  key={angle}
                  cols={[
                    `${angle}°`,
                    c.multiplier.toFixed(1),
                    unit === 'metric' ? formatShrinkMetric(c.shrinkPerInch) : formatShrink(c.shrinkPerInch),
                  ]}
                  theme={theme}
                  last={i === OFFSET_ANGLES.length - 1}
                />
              );
            })}
            <Text style={[styles.note, { color: theme.colors.textSecondary }]}>
              {unit === 'metric' ? t('lookup.offsetFormulaNoteMetric') : t('lookup.offsetFormulaNote')}
            </Text>
          </Section>
        </View>

        <View style={isWideWeb ? styles.wideCell : undefined}>
          <Section title={t('lookup.stubSection')}>
            <TableHeader cols={[t('lookup.sizeCol'), t('table.takeUp')]} theme={theme} />
            {TAKE_UP_OPTIONS.map((opt, i) => (
              <TableRow
                key={opt.size}
                cols={[opt.label, formatLength(opt.takeUpInches, unit)]}
                theme={theme}
                last={i === TAKE_UP_OPTIONS.length - 1}
              />
            ))}
            <Text style={[styles.note, { color: theme.colors.textSecondary }]}>
              {t('lookup.stubFormulaNote')}
            </Text>
          </Section>
        </View>

        <View style={isWideWeb ? styles.wideCell : undefined}>
          <Section title={t('lookup.saddleSection')}>
            <Text style={[styles.body, { color: theme.colors.textPrimary }]}>
              {t('lookup.saddleIntro')}
            </Text>
            <Text style={[styles.body, { color: theme.colors.textPrimary }]}>
              {t('lookup.saddle3Note')}
            </Text>
            <Text style={[styles.body, { color: theme.colors.textPrimary }]}>
              {t('lookup.saddle4Note')}
            </Text>
          </Section>
        </View>
      </View>

      <View style={{ marginTop: 12 }}>
        <TradeToolsCard source="reference" />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 32, width: '100%', maxWidth: 720, alignSelf: 'center' },
  wideGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' },
  wideCell: { flexBasis: '48%', flexGrow: 1, minWidth: 320 },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 4 },
  subtitle: { fontSize: 14, marginBottom: 16 },
  section: { marginBottom: 12, borderRadius: 10 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
    paddingVertical: 5,
    paddingHorizontal: 2,
    gap: 12,
    borderRadius: 6,
    overflow: 'hidden',
  },
  sectionTitle: { flex: 1, minWidth: 0, fontSize: 15.5, lineHeight: 20, fontWeight: '700' },
  chevronBox: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  sectionBody: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: Platform.OS === 'android' ? 1 : StyleSheet.hairlineWidth,
  },
  row: { flexDirection: 'row', paddingVertical: 9 },
  headerRow: { borderBottomWidth: 1, paddingBottom: 7 },
  cell: { flex: 1, fontSize: 14.5, fontVariant: ['tabular-nums'], includeFontPadding: false },
  cellRight: { textAlign: 'right' },
  headerCell: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  note: { fontSize: 12, marginTop: 8, lineHeight: 17 },
  body: { fontSize: 15, lineHeight: 24 },
  groupTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 4 },
  elecList: { gap: 8, marginBottom: 4 },
  elecCard: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, paddingHorizontal: 12, gap: 10 },
  elecIconBox: { width: 34, height: 34, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
