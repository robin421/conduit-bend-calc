import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { calculateOffset } from '../calculators/offset/offset';
import { calculateThreePointSaddle } from '../calculators/saddle/saddle';
import { calculateStubUpMark } from '../calculators/geometry/geometry';
import { defaultBenderSpec } from '../calculators/geometry/benderSpecs';
import { calculateVoltageDrop } from '../calculators/voltageDrop/voltageDrop';
import { calculateWireSize } from '../calculators/wireSize/wireSize';
import Card from './card';
import ImperialInput from './imperialInput';
import NumberField, { parseNumberInput } from './numberField';
import { PostCalcCtaCard } from './playStoreCta';
import ResultGroup from './resultGroup';
import { VOLTAGE_DROP_LIMITS, wireSizeLabel, type OffsetAngle, type WireSize } from '../constants';
import { useI18n } from '../i18n';
import { logAmplitudeEvent, trackAmplitudeActivationIfNeeded } from '../lib/amplitude';
import { normalizeToolName, useCalculatorAnalytics, type CalculatorSlug } from '../lib/analytics';
import { CONDUIT_SIZE_NOT_SELECTED } from '../lib/conduitSize';
import { useDebouncedCalculationCompleted } from '../lib/useDebouncedCalculationCompleted';
import { useUnitSystem } from '../lib/unitStore';
import { formatInputValueForUnit, formatLength, formatMeasurement, formatTotalInchesHint } from '../lib/units';
import { useTheme } from '../theme';

export type QuickCalcMode = 'offset' | 'stub' | 'saddle3' | 'voltage_drop' | 'wire_sizing';

interface Props {
  /** 打开某个计算器的完整版（带示意图、校准等）。 */
  onOpenTool: (mode: QuickCalcMode) => void;
  /** 访客第一次算出自己的结果时调用一次。 */
  onCalculated?: () => void;
}

/** 五个核心计算器全部平铺为可见按钮，不藏在菜单或滚动区里。 */
const MODES = [
  { key: 'offset', labelKey: 'webQuick.modeOffset', openKey: 'webQuick.openOffset' },
  { key: 'stub', labelKey: 'webQuick.modeStub', openKey: 'webQuick.openStub' },
  { key: 'saddle3', labelKey: 'webQuick.modeSaddle3', openKey: 'webQuick.openSaddle3' },
  { key: 'voltage_drop', labelKey: 'webQuick.modeVoltageDrop', openKey: 'webQuick.openVoltageDrop' },
  { key: 'wire_sizing', labelKey: 'webQuick.modeWireSize', openKey: 'webQuick.openWireSize' },
] as const;

const STUB_PRESETS_INCHES = [6, 10, 12, 18, 24];
const OFFSET_PRESETS_INCHES = [2, 4, 6, 8, 10];
const SADDLE_PRESETS_INCHES = [1, 2, 3, 4, 6];
const OFFSET_ANGLES: readonly OffsetAngle[] = [10, 22.5, 30, 45, 60];
const SADDLE_ANGLES: readonly OffsetAngle[] = [45, 60];
const VOLTAGES = [120, 208, 240, 277, 480] as const;
const DROP_WIRE_SIZES: readonly WireSize[] = ['14', '12', '10', '8', '6', '4'];

const EMT_TAKE_UPS: Record<string, { takeUp: number; radius: number }> = {
  '1/2"': { takeUp: 5, radius: 4 },
  '3/4"': { takeUp: 6, radius: 4.5 },
  '1"': { takeUp: 8, radius: 5.75 },
};

/** 计算完成上报：1000ms 防抖、同一输入只记一次。 */
function useQuickCalcTracking(
  bendType: CalculatorSlug,
  signature: string | null,
  conduitSize = CONDUIT_SIZE_NOT_SELECTED,
): void {
  const { unit } = useUnitSystem();
  const unitSystem = unit === 'metric' ? 'metric' : 'imperial';
  useCalculatorAnalytics(bendType, signature, { unitSystem });
  useDebouncedCalculationCompleted(
    bendType,
    signature,
    unitSystem,
    (type, opts) => {
      const props = {
        calculator: type,
        bend_type: type,
        tool_name: normalizeToolName(type),
        conduit_size: conduitSize,
        unit_system: opts.unitSystem,
        unit_mode: opts.unitMode,
        platform: 'web',
        page_slug: 'home',
        source: 'home_quick_calc',
      };
      logAmplitudeEvent('calculation_completed', props);
      trackAmplitudeActivationIfNeeded(props);
    },
    unit,
  );
}

/** 单选按钮行：规格、角度、常用值。 */
function ChipRow<T extends string | number>({
  label,
  options,
  value,
  onChange,
  format = String,
}: {
  label: string;
  options: readonly T[];
  value: T | null;
  onChange: (next: T) => void;
  format?: (option: T) => string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.presetRow}>
      <Text style={[styles.subLabel, { color: theme.colors.textSecondary }]}>{label}</Text>
      {options.map((option) => {
        const selected = option === value;
        return (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(option)}
            style={(state) => {
              const { hovered, focused } = state as { hovered?: boolean; focused?: boolean };
              return [
                styles.chip,
                {
                  borderRadius: theme.radius,
                  backgroundColor: selected ? theme.colors.primary : theme.colors.card,
                  borderColor: selected
                    ? theme.colors.primary
                    : Platform.OS === 'web' && hovered
                      ? theme.colors.textSecondary
                      : theme.colors.border,
                },
                focusOutline(focused, selected ? theme.colors.accent : theme.colors.accentText),
              ];
            }}
          >
            <Text
              style={{
                color: selected ? theme.colors.onPrimary : theme.colors.textPrimary,
                fontSize: 14,
                fontWeight: '600',
                fontVariant: ['tabular-nums'],
              }}
            >
              {format(option)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function focusOutline(focused: boolean | undefined, color: string): object | null {
  return Platform.OS === 'web' && focused
    ? { outlineStyle: 'solid', outlineWidth: 2, outlineColor: color }
    : null;
}

/** 长度输入 + 常用值。`touch` 只在访客自己改动时触发，换单位的自动换算不算。 */
function useLengthField(defaultInches: number, touch: () => void) {
  const { unit } = useUnitSystem();
  const [text, setText] = useState(() => formatInputValueForUnit(defaultInches, unit));
  const [inches, setInches] = useState<number | null>(defaultInches);
  const prevUnitRef = useRef(unit);
  useEffect(() => {
    if (prevUnitRef.current === unit) return;
    prevUnitRef.current = unit;
    if (inches !== null && inches > 0) setText(formatInputValueForUnit(inches, unit));
  }, [unit, inches]);
  return {
    text,
    inches,
    onParsedChange: setInches,
    onChangeText: (value: string) => {
      touch();
      setText(value);
    },
    pickPreset: (value: number) => {
      touch();
      setInches(value);
      setText(unit === 'metric' ? `${Math.round(value * 25.4)}` : `${value}`);
    },
  };
}

/** 结果卡；访客自己算出结果后，紧跟着出现安装卡。 */
function QuickResult({ touched, ...result }: { touched: boolean } & ComponentProps<typeof ResultGroup>) {
  return (
    <>
      <ResultGroup {...result} />
      {touched && result.hero.value ? <PostCalcCtaCard pageSlug="home" /> : null}
    </>
  );
}

interface PanelProps {
  /** 访客第一次改动输入时调用；默认示例值本身不算一次计算。 */
  onTouch: () => void;
  touched: boolean;
}

function useFormatPreset(): (inches: number) => string {
  const { unit } = useUnitSystem();
  return useCallback(
    (inches: number) => (unit === 'metric' ? `${Math.round(inches * 25.4)}` : `${inches}"`),
    [unit],
  );
}

function StubPanel({ onTouch, touched }: PanelProps) {
  const { t } = useI18n();
  const { unit } = useUnitSystem();
  const formatPreset = useFormatPreset();
  const [size, setSize] = useState('1/2"');
  const height = useLengthField(12, onTouch);

  const spec = useMemo(
    () => ({
      ...defaultBenderSpec(),
      conduit: `EMT ${size}`,
      takeUp: EMT_TAKE_UPS[size].takeUp,
      centerlineRadius: EMT_TAKE_UPS[size].radius,
    }),
    [size],
  );
  const mark = height.inches === null ? null : calculateStubUpMark(height.inches, spec);
  useQuickCalcTracking(
    'stub',
    touched && mark !== null ? `web_stub|${height.inches}|${size}` : null,
    `${size.replace('"', '')} EMT`,
  );

  const markMeasurement = mark !== null ? formatMeasurement(mark, unit) : undefined;
  return (
    <>
      <ChipRow
        label={t('webQuick.emtSize')}
        options={Object.keys(EMT_TAKE_UPS)}
        value={size}
        onChange={(next) => {
          onTouch();
          setSize(next);
        }}
      />
      <ImperialInput
        label={t('webQuick.targetHeight')}
        value={height.text}
        onChangeText={height.onChangeText}
        onParsedChange={height.onParsedChange}
        unit={unit}
        placeholder={unit === 'metric' ? t('placeholder.mm300') : t('placeholder.inch12')}
      />
      <ChipRow
        label={t('webQuick.presets')}
        options={STUB_PRESETS_INCHES}
        value={height.inches}
        onChange={height.pickPreset}
        format={formatPreset}
      />
      <QuickResult
        touched={touched}
        hero={{
          label: t('webQuick.markLocation', { takeUp: formatLength(spec.takeUp, unit) }),
          value: markMeasurement?.value,
          unit: markMeasurement?.unit,
          subvalue: mark !== null ? formatTotalInchesHint(mark, unit) ?? undefined : undefined,
        }}
        hint={mark === null ? t('webQuick.stubTooShort') : undefined}
      />
    </>
  );
}

function OffsetPanel({ onTouch, touched }: PanelProps) {
  const { t } = useI18n();
  const { unit } = useUnitSystem();
  const formatPreset = useFormatPreset();
  const [angle, setAngle] = useState<OffsetAngle>(30);
  const height = useLengthField(6, onTouch);

  const result = height.inches === null ? null : calculateOffset(height.inches, angle);
  useQuickCalcTracking('offset', touched && result ? `web_offset|${height.inches}|${angle}` : null);

  return (
    <>
      <ChipRow
        label={t('webQuick.bendAngle')}
        options={OFFSET_ANGLES}
        value={angle}
        onChange={(next) => {
          onTouch();
          setAngle(next);
        }}
        format={(value) => `${value}°`}
      />
      <ImperialInput
        label={t('webQuick.offsetHeight')}
        value={height.text}
        onChangeText={height.onChangeText}
        onParsedChange={height.onParsedChange}
        unit={unit}
        placeholder={unit === 'metric' ? t('placeholder.mm150') : t('placeholder.inch6')}
      />
      <ChipRow
        label={t('webQuick.presets')}
        options={OFFSET_PRESETS_INCHES}
        value={height.inches}
        onChange={height.pickPreset}
        format={formatPreset}
      />
      <QuickResult
        touched={touched}
        hero={{
          label: t('webQuick.distance'),
          value: result ? formatLength(result.distanceBetweenBends, unit) : undefined,
          subvalue: result ? formatTotalInchesHint(result.distanceBetweenBends, unit) ?? undefined : undefined,
        }}
        rows={[
          { label: t('webQuick.shrink'), value: result ? formatLength(result.shrink, unit) : undefined },
        ]}
        hint={result === null ? t('webQuick.offsetEmpty') : undefined}
      />
    </>
  );
}

function SaddlePanel({ onTouch, touched }: PanelProps) {
  const { t } = useI18n();
  const { unit } = useUnitSystem();
  const formatPreset = useFormatPreset();
  const [angle, setAngle] = useState<OffsetAngle>(45);
  const height = useLengthField(3, onTouch);

  const result = height.inches === null ? null : calculateThreePointSaddle(height.inches, angle);
  useQuickCalcTracking('saddle3', touched && result ? `web_saddle3|${height.inches}|${angle}` : null);

  return (
    <>
      <ChipRow
        label={t('webQuick.centerAngle')}
        options={SADDLE_ANGLES}
        value={angle}
        onChange={(next) => {
          onTouch();
          setAngle(next);
        }}
        format={(value) => `${value}°`}
      />
      <ImperialInput
        label={t('calc.obstacleHeight')}
        value={height.text}
        onChangeText={height.onChangeText}
        onParsedChange={height.onParsedChange}
        unit={unit}
        placeholder={unit === 'metric' ? '76' : '3'}
      />
      <ChipRow
        label={t('webQuick.presets')}
        options={SADDLE_PRESETS_INCHES}
        value={height.inches}
        onChange={height.pickPreset}
        format={formatPreset}
      />
      <QuickResult
        touched={touched}
        hero={{
          label: t('webQuick.sideMarks'),
          value: result ? formatLength(result.markSpacingInches, unit) : undefined,
        }}
        rows={[
          {
            label: t('saddle3.centerMarkShrink'),
            value: result ? formatLength(result.shrinkInches ?? 0, unit) : undefined,
          },
        ]}
        hint={result === null ? t('webQuick.saddleEmpty') : undefined}
      />
    </>
  );
}

function VoltageDropPanel({ onTouch, touched }: PanelProps) {
  const { t } = useI18n();
  const [volts, setVolts] = useState<number>(120);
  const [size, setSize] = useState<WireSize>('12');
  const [ampsText, setAmpsText] = useState('16');
  const [feetText, setFeetText] = useState('100');

  const amps = parseNumberInput(ampsText);
  const lengthFt = parseNumberInput(feetText);
  const result =
    amps === null || lengthFt === null
      ? null
      : calculateVoltageDrop({ metal: 'copper', size, amps, lengthFt, volts, phase: 1 });
  useQuickCalcTracking(
    'voltage_drop',
    touched && result ? `web_voltage_drop|${volts}|${size}|${amps}|${lengthFt}` : null,
  );

  const limit = Math.round(VOLTAGE_DROP_LIMITS.branch * 100);
  const pass = result !== null && result.dropFraction <= VOLTAGE_DROP_LIMITS.branch;
  return (
    <>
      <ChipRow
        label={t('webQuick.voltage')}
        options={VOLTAGES}
        value={volts}
        onChange={(next) => {
          onTouch();
          setVolts(next);
        }}
      />
      <ChipRow
        label={t('webQuick.copperAwg')}
        options={DROP_WIRE_SIZES}
        value={size}
        onChange={(next) => {
          onTouch();
          setSize(next);
        }}
      />
      <NumberField
        label={t('voltageDrop.ampsLabel')}
        unit="A"
        value={ampsText}
        onChangeText={(text) => {
          onTouch();
          setAmpsText(text);
        }}
        placeholder={t('voltageDrop.ampsPlaceholder')}
      />
      <NumberField
        label={t('voltageDrop.distanceLabel', { unit: 'ft' })}
        unit="ft"
        value={feetText}
        onChangeText={(text) => {
          onTouch();
          setFeetText(text);
        }}
        placeholder={t('voltageDrop.distancePlaceholderFt')}
      />
      <QuickResult
        touched={touched}
        hero={{
          label: t('webQuick.dropSinglePhase'),
          value: result ? `${(result.dropFraction * 100).toFixed(2)}%` : undefined,
        }}
        rows={[
          {
            label: t('voltageDrop.statusRow', { limit }),
            value: result
              ? t(pass ? 'voltageDrop.statusPass' : 'voltageDrop.statusFail', { limit })
              : undefined,
          },
        ]}
        hint={result === null ? t('webQuick.electricalEmpty') : undefined}
      />
    </>
  );
}

function WireSizePanel({ onTouch, touched }: PanelProps) {
  const { t } = useI18n();
  const [ampsText, setAmpsText] = useState('16');
  const [continuous, setContinuous] = useState<'no' | 'yes'>('yes');

  const amps = parseNumberInput(ampsText);
  const result =
    amps === null
      ? null
      : calculateWireSize({ metal: 'copper', amps, continuous: continuous === 'yes' });
  useQuickCalcTracking(
    'wire_sizing',
    touched && result ? `web_wire_sizing|${amps}|${continuous}` : null,
  );

  return (
    <>
      <ChipRow
        label={t('wireSize.continuousLabel')}
        options={['no', 'yes'] as const}
        value={continuous}
        onChange={(next) => {
          onTouch();
          setContinuous(next);
        }}
        format={(value) => t(value === 'yes' ? 'wireSize.continuousYes' : 'wireSize.continuousNo')}
      />
      <NumberField
        label={t('wireSize.ampsLabel')}
        unit="A"
        value={ampsText}
        onChangeText={(text) => {
          onTouch();
          setAmpsText(text);
        }}
        placeholder={t('wireSize.ampsPlaceholder')}
      />
      <QuickResult
        touched={touched}
        hero={{
          label: t('webQuick.minCopper'),
          value: result ? wireSizeLabel(result.size) : undefined,
        }}
        rows={[
          {
            label: t('wireSize.ampacityRow', { col: result?.column ?? 60 }),
            value: result ? `${result.ampacity} A` : undefined,
          },
        ]}
        hint={result === null ? t('webQuick.electricalEmpty') : undefined}
      />
    </>
  );
}

const PANELS: Record<QuickCalcMode, (props: PanelProps) => ReactNode> = {
  offset: OffsetPanel,
  stub: StubPanel,
  saddle3: SaddlePanel,
  voltage_drop: VoltageDropPanel,
  wire_sizing: WireSizePanel,
};

export default function WebQuickCalculator({ onOpenTool, onCalculated }: Props) {
  const theme = useTheme();
  const { t } = useI18n();
  const { unit } = useUnitSystem();
  const [mode, setMode] = useState<QuickCalcMode>('offset');
  const [touched, setTouched] = useState<ReadonlySet<QuickCalcMode>>(new Set());

  const handleTouch = (key: QuickCalcMode) => {
    if (touched.has(key)) return;
    if (touched.size === 0) onCalculated?.();
    setTouched(new Set(touched).add(key));
  };

  return (
    <Card style={[styles.container, { borderColor: theme.colors.border, borderWidth: 1, borderRadius: theme.radius }]}>
      <Text accessibilityRole="header" style={[styles.headerTitle, { color: theme.colors.textPrimary }]}>
        {t('webQuick.title')}
      </Text>
      <View style={styles.modeRow}>
        {MODES.map((item) => {
          const selected = mode === item.key;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => {
                if (selected) return;
                logAmplitudeEvent('web_quick_calc_mode_changed', { mode: item.key, unit });
                setMode(item.key);
              }}
              style={(state) => {
                const { focused } = state as { focused?: boolean };
                return [
                  styles.modeButton,
                  {
                    borderRadius: theme.radius,
                    backgroundColor: selected ? theme.colors.primary : theme.colors.background,
                    borderColor: selected ? theme.colors.primary : theme.colors.border,
                  },
                  focusOutline(focused, selected ? theme.colors.accent : theme.colors.accentText),
                ];
              }}
            >
              <Text
                style={{
                  color: selected ? theme.colors.onPrimary : theme.colors.textPrimary,
                  fontSize: 13,
                  fontWeight: '600',
                  textAlign: 'center',
                }}
              >
                {t(item.labelKey)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* 隐藏而不卸载：切换回来时输入还在，未上报的计算也不会丢。 */}
      {MODES.map((item) => {
        const Panel = PANELS[item.key];
        return (
          <View key={item.key} style={{ gap: theme.spacing.sm, display: mode === item.key ? 'flex' : 'none' }}>
            <Panel onTouch={() => handleTouch(item.key)} touched={touched.has(item.key)} />
            <Text
              accessibilityRole="link"
              onPress={() => {
                logAmplitudeEvent('web_quick_calc_open_tool', { target: item.key, source: 'web_quick_calc' });
                onOpenTool(item.key);
              }}
              style={[styles.fullLink, { color: theme.colors.accentText }]}
            >
              {t(item.openKey)}
            </Text>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    borderRadius: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  modeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  modeButton: {
    flexGrow: 1,
    flexBasis: '30%',
    minHeight: 44,
    paddingHorizontal: 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: '500',
    marginRight: 4,
  },
  chip: {
    minWidth: 44,
    height: 44,
    paddingHorizontal: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullLink: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
    paddingVertical: 10,
    minHeight: 44,
  },
});
