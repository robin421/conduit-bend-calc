import { useMemo, useState } from 'react';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';

import { calculateVoltageDrop, smallestSizeWithinDrop } from '../calculators/voltageDrop/voltageDrop';
import type { Phase } from '../calculators/voltageDrop/voltageDrop';
import Card from '../components/card';
import NumberField, { parseNumberInput } from '../components/numberField';
import OptionRow from '../components/optionRow';
import { PostCalcCtaCard } from '../components/playStoreCta';
import ResultGroup from '../components/resultGroup';
import WarningBar from '../components/warningBar';
import WebCalcShell from '../components/webCalcShell';
import { DC_RESISTANCE_OHM_PER_KFT, VOLTAGE_DROP_LIMITS, WIRE_SIZES, wireSizeLabel } from '../constants';
import type { ConductorMetal, WireSize } from '../constants';
import type { LayoutWarning } from '../calculators/warnings/warnings';
import { useI18n } from '../i18n';
import { useScreenMemory } from '../lib/screenMemory';
import { useCalculatorAnalytics } from '../lib/analytics';
import { useFirebaseCalculationCompleted } from '../lib/firebase';
import { useReviewOnSuccessfulCalc } from '../lib/inAppReview';
import { useUnitSystem } from '../lib/unitStore';
import { useTheme } from '../theme';

const FT_PER_M = 3.28084;
const VOLTAGES = [120, 208, 240, 277, 480] as const;
const LIMITS = ['branch', 'total'] as const;
const COMMON_WIRE_SIZES: ReadonlySet<WireSize> = new Set(['14', '12', '10', '8', '6', '4']);

export default function VoltageDropScreen() {
  const theme = useTheme();
  const { t } = useI18n();
  const { unit } = useUnitSystem();
  const metric = unit === 'metric';
  const { fontScale } = useWindowDimensions();
  // 两栏放不下完整的输入示例和单位时自动换行，按卡片实际可用宽度分配。
  const fieldStyle = { flexGrow: 1, flexShrink: 1, flexBasis: (metric ? 144 : 160) * fontScale };
  const [m, setM] = useScreenMemory('voltageDrop', {
    metal: 'copper' as ConductorMetal,
    phase: 1 as Phase,
    volts: 120 as (typeof VOLTAGES)[number],
    size: '12' as WireSize,
    ampsText: '',
    lengthText: '',
    limit: 'branch' as (typeof LIMITS)[number],
  });

  const amps = parseNumberInput(m.ampsText);
  const length = parseNumberInput(m.lengthText);
  const ampsError = amps !== null && !(amps > 0) ? t('wireSize.ampsErrorPositive') : undefined;
  const lengthError = length !== null && !(length > 0) ? t('voltageDrop.distanceError') : undefined;
  const lengthFt = length !== null && length > 0 ? (metric ? length * FT_PER_M : length) : null;
  const sizes = WIRE_SIZES.filter((s) => DC_RESISTANCE_OHM_PER_KFT[m.metal][s] !== undefined);
  const size = sizes.includes(m.size) ? m.size : sizes[0];
  const [showAllSizes, setShowAllSizes] = useState(() => !COMMON_WIRE_SIZES.has(size));
  const commonSizes = sizes.filter((s) => COMMON_WIRE_SIZES.has(s));
  const wireOptions = showAllSizes || !COMMON_WIRE_SIZES.has(size) ? sizes : commonSizes;
  const limit = VOLTAGE_DROP_LIMITS[m.limit];

  const result = useMemo(() => {
    if (amps === null || ampsError || lengthFt === null) return null;
    return calculateVoltageDrop({ metal: m.metal, size, amps, lengthFt, volts: m.volts, phase: m.phase });
  }, [amps, ampsError, lengthFt, m.metal, size, m.volts, m.phase]);

  const signature = result ? `voltage_drop|${m.metal}|${size}|${amps}|${lengthFt}|${m.volts}|${m.phase}` : null;
  const unitSystem = metric ? 'metric' : 'imperial';
  const noteReviewInteraction = useReviewOnSuccessfulCalc(signature, result ? 'ok' : undefined);
  useCalculatorAnalytics('voltage_drop', signature, { unitSystem });
  useFirebaseCalculationCompleted('voltage_drop', signature, { unitSystem, unitMode: unit });

  const suggestion = useMemo(() => {
    if (!result || result.dropFraction <= limit || amps === null || lengthFt === null) return undefined;
    return smallestSizeWithinDrop({ metal: m.metal, amps, lengthFt, volts: m.volts, phase: m.phase }, limit);
  }, [result, limit, amps, lengthFt, m.metal, m.volts, m.phase]);

  const warnings: LayoutWarning[] = [];
  if (result && result.dropFraction > limit) {
    const limitPct = Math.round(limit * 100);
    const metalLabel =
      m.metal === 'copper' ? t('wireSize.copper').toLowerCase() : t('wireSize.aluminum').toLowerCase();
    warnings.push({
      level: 'warning',
      message: suggestion
        ? t('voltageDrop.overLimitAlert', {
            limit: limitPct,
            wire: wireSizeLabel(suggestion),
            metal: metalLabel,
          })
        : t('voltageDrop.over500Alert', { limit: limitPct }),
    });
  }

  const copyText = result
    ? `Voltage Drop: ${(result.dropFraction * 100).toFixed(2)}% (${result.dropVolts.toFixed(2)} V drop, ${result.endVolts.toFixed(1)} V at load) · #${size} ${m.metal} · ${m.volts}V ${m.phase}ph`
    : null;
  const statusBadge = result
    ? result.dropFraction > limit
      ? { label: `OVER ${Math.round(limit * 100)}%`, tone: 'warning' as const }
      : { label: 'OK', tone: 'success' as const }
    : undefined;

  const inputCard = (
    <Card style={{ padding: 12, gap: 10, borderRadius: theme.radii.card }}>
      <OptionRow label={t('wireSize.conductorShort')} unitHint="MATERIAL" options={['copper', 'aluminum'] as const} value={m.metal} format={(x) => (x === 'copper' ? t('wireSize.copper') : t('wireSize.aluminum'))} onChange={(metal) => { noteReviewInteraction(); setM((p) => ({ ...p, metal })); }} />
      <OptionRow label={t('voltageDrop.phaseShort')} unitHint={t('lookup.system')} options={[1, 3] as const} value={m.phase} format={(x) => (x === 1 ? t('voltageDrop.phase1Short') : t('voltageDrop.phase3Short'))} onChange={(phase) => { noteReviewInteraction(); setM((p) => ({ ...p, phase })); }} />
      <OptionRow label={t('voltageDrop.voltageShort')} unitHint="V" options={VOLTAGES} value={m.volts} perRow={5} onChange={(volts) => { noteReviewInteraction(); setM((p) => ({ ...p, volts })); }} />
      <OptionRow label={t('voltageDrop.wireShort')} unitHint="AWG" options={wireOptions} value={size} perRow={6} onChange={(s) => { noteReviewInteraction(); setM((p) => ({ ...p, size: s })); }} />
      {sizes.length > commonSizes.length ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowAllSizes((prev) => !prev)}
          hitSlop={6}
          style={{ alignSelf: 'flex-start', paddingVertical: 2 }}
        >
          <Text style={{ color: theme.colors.accentText, fontSize: 12, fontWeight: '600' }}>
            {showAllSizes || !COMMON_WIRE_SIZES.has(size)
              ? `${t('common.fewerWireSizes')} ▴`
              : `${t('common.moreWireSizes')} ▾`}
          </Text>
        </Pressable>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <View style={fieldStyle}>
          <NumberField label={t('wireSize.loadLabel')} unit="A" unitHint="A" value={m.ampsText} onChangeText={(ampsText) => { noteReviewInteraction(); setM((p) => ({ ...p, ampsText })); }} placeholder={t('voltageDrop.ampsPlaceholder')} error={ampsError} />
        </View>
        <View style={fieldStyle}>
          <NumberField label={t('voltageDrop.oneWayLength')} unit={metric ? 'm' : 'ft'} unitHint={metric ? 'M' : 'FT'} value={m.lengthText} onChangeText={(lengthText) => { noteReviewInteraction(); setM((p) => ({ ...p, lengthText })); }} placeholder={metric ? t('voltageDrop.distancePlaceholderM') : t('voltageDrop.distancePlaceholderFt')} error={lengthError} />
        </View>
      </View>
      <OptionRow label={t('voltageDrop.limitLabel')} unitHint="NEC" options={LIMITS} value={m.limit} format={(x) => (x === 'branch' ? t('voltageDrop.limitBranch') : t('voltageDrop.limitTotal'))} onChange={(l) => { noteReviewInteraction(); setM((p) => ({ ...p, limit: l })); }} />
    </Card>
  );

  const noteText = (
    <Text style={{ color: theme.colors.textSecondary, fontSize: 12.5, lineHeight: 18 }}>
      {t('voltageDrop.necNote')}
    </Text>
  );

  const resultBlock = (
    <>
      <ResultGroup
        hero={{ label: t('home.tool.voltageDrop.name'), value: result ? (result.dropFraction * 100).toFixed(2) : undefined, unit: '%' }}
        rows={
          result
            ? [
                { label: t('voltageDrop.dropVoltsRow'), value: result.dropVolts.toFixed(2), unit: 'V' },
                { label: t('voltageDrop.endVoltsRow'), value: result.endVolts.toFixed(1), unit: 'V' },
              ]
            : []
        }
        hint={t('voltageDrop.enterLoadLengthHint')}
        copyText={copyText}
        toolName="voltage_drop"
        statusBadge={statusBadge}
      />
      {signature ? <PostCalcCtaCard pageSlug="VoltageDrop" /> : null}
      <WarningBar warnings={warnings} />
      {Platform.OS === 'web' ? noteText : null}
    </>
  );

  return (
    <WebCalcShell
      title={t('home.tool.voltageDrop.name')}
      spacing="md"
      left={Platform.OS === 'web' ? inputCard : resultBlock}
      right={
        Platform.OS === 'web' ? (
          resultBlock
        ) : (
          <>
            {inputCard}
            {noteText}
          </>
        )
      }
    />
  );
}
