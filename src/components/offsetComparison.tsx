import { memo } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import type { OffsetComparison as Results, OffsetComparisonRow } from '../calculators/offset/offsetComparison';
import type { Lang } from '../i18n/lang';
import { formatLength, type UnitSystem } from '../lib/units';
import { useTheme } from '../theme';
import StatusBadge from './statusBadge';

const COPY = {
  en: {
    current: 'Current', alternative: 'Alternative', spacing: 'Spacing', shrink: 'Shrink',
    angle: 'Angle', check: 'Check', feasible: 'Pass', tight: 'Tight', impossible: 'Blocked',
    run: 'First mark falls at or before the pipe end.',
    overlap: 'The bends overlap.',
    short: 'Very little straight length between bends.',
    unchecked: 'Bend clearance only. Add obstacle distance to check the first mark.',
    checked: 'Checked bend clearance and first mark position.',
    noAlternative: 'No other preset passes the available checks.',
    nearest: 'Closest passing alternative',
  },
  es: {
    current: 'Actual', alternative: 'Alternativa', spacing: 'Separación', shrink: 'Contracción',
    angle: 'Ángulo', check: 'Estado', feasible: 'Viable', tight: 'Justo', impossible: 'No viable',
    run: 'La primera marca queda en el extremo del tubo o fuera de él.',
    overlap: 'Las curvas se superponen.',
    short: 'Queda muy poco tramo recto entre curvas.',
    unchecked: 'Solo se revisó el tramo recto. Añade la distancia al obstáculo para revisar la primera marca.',
    checked: 'Se revisaron el tramo recto y la posición de la primera marca.',
    noAlternative: 'Ningún otro ángulo supera las comprobaciones disponibles.',
    nearest: 'Alternativa viable más cercana',
  },
} as const;

export interface OffsetComparisonProps {
  comparison: Results;
  isPro: boolean;
  unit: UnitSystem;
  lang: Lang;
}

/** 紧凑表格按列对齐读数，大字号和窄屏改为逐项显示。不会自动切换角度。 */
function OffsetComparison({ comparison, isPro, unit, lang }: OffsetComparisonProps) {
  const theme = useTheme();
  const c = theme.colors;
  const t = COPY[lang];
  const { width, fontScale } = useWindowDimensions();
  const { current, alternative } = comparison;
  if (!current) return null;
  const rows = isPro ? comparison.rows : alternative ? [current, alternative] : [current];
  const measure = { fontFamily: theme.fonts.mono, color: c.textPrimary };
  const label = { color: c.textSecondary };
  const compact = isPro && width / fontScale >= (lang === 'es' ? 380 : 350);
  const limits: Array<[string, (row: OffsetComparisonRow) => boolean]> = [
    [t.run, row => row.runStatus === 'impossible'],
    [t.overlap, row => row.feasibility.status === 'impossible'],
    [t.short, row => row.feasibility.status === 'tight'],
  ];
  return (
    <View style={styles.container}>
      {isPro && (
        <Text style={[styles.summary, { color: c.primaryText }]}>
          {t.current} {current.angle}°{alternative ? '  ·  ' + t.nearest + ' ' + alternative.angle + '°' : ''}
        </Text>
      )}
      <View style={compact ? [styles.box, { borderColor: c.border, borderRadius: theme.radii.card }] : styles.container}>
        {compact && (
          <View style={[styles.line, { backgroundColor: c.surfaceElevated }]}>
            <Text style={[styles.degree, styles.column, label]}>{t.angle}</Text>
            <Text style={[styles.spacing, styles.column, label]}>{t.spacing}</Text>
            <Text style={[styles.shrink, styles.column, label]}>{t.shrink}</Text>
            <Text style={[styles.status, styles.column, label]}>{t.check}</Text>
          </View>
        )}
        {rows.map(row => {
          const selected = row.angle === current.angle;
          const spacing = formatLength(row.spacingInches, unit);
          const shrink = formatLength(row.shrinkInches, unit);
          const badge = <StatusBadge label={t[row.status]} style={compact ? { alignSelf: 'flex-end' } : undefined}
            tone={row.status === 'feasible' ? 'success' : row.status === 'tight' ? 'warning' : 'danger'} />;
          const bg = { backgroundColor: selected ? c.selection : c.card };
          const a11y = [row.angle + '°', selected ? t.current : null, t.spacing, spacing, t.shrink, shrink, t[row.status]]
            .filter(Boolean).join(', ');
          return compact ? (
            <View key={row.angle} accessible accessibilityLabel={a11y}
              style={[styles.line, styles.divider, bg, { borderColor: c.border }]}>
              <Text style={[styles.degree, styles.value, measure, { fontWeight: '700' }]}>{row.angle}°</Text>
              <Text style={[styles.spacing, styles.value, measure]}>{spacing}</Text>
              <Text style={[styles.shrink, styles.value, measure]}>{shrink}</Text>
              <View style={[styles.status, { alignItems: 'flex-end' }]}>{badge}</View>
            </View>
          ) : (
            <View key={row.angle} accessible accessibilityLabel={a11y} style={[styles.card, bg, {
              borderColor: selected ? c.accentText : c.border, borderRadius: theme.radii.card,
            }]}>
              <View style={styles.heading}>
                <Text style={[styles.angle, measure]}>{row.angle}°{selected ? ' · ' + t.current : !isPro ? ' · ' + t.alternative : ''}</Text>
                {badge}
              </View>
              <View style={styles.heading}>
                <View style={styles.field}>
                  <Text style={[styles.column, label]}>{t.spacing}</Text>
                  <Text style={[styles.value, measure]}>{spacing}</Text>
                </View>
                <View style={styles.field}>
                  <Text style={[styles.column, label]}>{t.shrink}</Text>
                  <Text style={[styles.value, measure]}>{shrink}</Text>
                </View>
              </View>
            </View>
          );
        })}
      </View>
      {limits.map(([reason, applies]) => {
        const angles = rows.filter(applies).map(row => row.angle + '°');
        return angles.length ? (
          <Text key={reason} style={[styles.reason, { color: c.textPrimary }]}>{angles.join(', ')} · {reason}</Text>
        ) : null;
      })}
      {!alternative && <Text style={[styles.reason, label]}>{t.noAlternative}</Text>}
      <Text style={[styles.reason, label]}>{current.runStatus === 'unchecked' ? t.unchecked : t.checked}</Text>
    </View>
  );
}

export default memo(OffsetComparison);

const styles = StyleSheet.create({
  container: { gap: 8 },
  summary: { fontSize: 14, fontWeight: '600', lineHeight: 21 },
  box: { borderWidth: 1, overflow: 'hidden' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, paddingHorizontal: 8, paddingVertical: 7 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  degree: { flex: 0.72 },
  spacing: { flex: 1.35, textAlign: 'right' },
  shrink: { flex: 1.1, textAlign: 'right' },
  status: { flex: 1.15, textAlign: 'right' },
  card: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, gap: 6 },
  heading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  field: { flexGrow: 1, flexBasis: 115, gap: 2 },
  angle: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  column: { fontSize: 12, fontWeight: '600' },
  value: { fontSize: 14, fontVariant: ['tabular-nums'] },
  reason: { fontSize: 13, lineHeight: 19 },
});
