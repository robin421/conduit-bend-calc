import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  createCustomSpec,
  displaySpecName,
  findBenderSpec,
  isHookDatum,
  listPresetBrands,
  listPresetConduits,
  listPresetModels,
} from '../calculators/geometry/benderSpecs';
import type { BenderBrand, BenderSpec } from '../constants';
import { useI18n } from '../i18n';
import { useBenderProfiles } from '../lib/benderProfileStore';
import { formatSignedDelta } from '../lib/pendingCalibrationDraftStore';
import { matchesConduitType, type ConduitType } from '../lib/profile';
import { useProAccess } from '../lib/proStore';
import { formatLength, normalizeDecimalSeparator } from '../lib/units';
import { useUnitSystem } from '../lib/unitStore';
import { useTheme } from '../theme';
import BigButton from './bigButton';
import { resolveCustomCreateMode } from './benderPickerGating';
import { ChevronDownIcon, WrenchIcon } from './toolIcons';

interface BenderPickerProps {
  startCustom?: boolean;
  /** 当前选中的规格 */
  spec: BenderSpec;
  /** 已保存的 Custom 规格（最新在前） */
  customSpecs: readonly BenderSpec[];
  /** 选中预设或已有 Custom 时回调 */
  onChange: (spec: BenderSpec) => void;
  /** 手动创建 Custom 规格时回调（父组件负责持久化并选中） */
  onCreateCustom: (spec: BenderSpec) => void;
  /** 是否允许 Custom / 手动新建；Guided Calibration 只需 Standard 预设。 */
  allowCustom?: boolean;
  /** 锁定态点击 "Unlock Pro" 时回调（通常导航到 Paywall）。 */
  onUnlockPro?: () => void;
  /** 仅展示指定导体材质（EMT / Rigid）的预设；缺省展示全部。 */
  conduitTypeFilter?: ConduitType;
}

function formatNum(value: number): string {
  return String(Math.round(value * 10000) / 10000);
}

/** 该品牌下属于指定材质的型号（材质缺省时返回全部）。 */
function modelsFor(brand: BenderBrand, filter?: ConduitType): string[] {
  const all = listPresetModels(brand);
  if (!filter) {
    return all;
  }
  return all.filter((model) =>
    listPresetConduits(brand, model).some((conduit) =>
      matchesConduitType(conduit, filter),
    ),
  );
}

/** 某品牌 + 型号下属于指定材质的管径（材质缺省时返回全部）。 */
function conduitsFor(
  brand: BenderBrand,
  model: string,
  filter?: ConduitType,
): string[] {
  const all = listPresetConduits(brand, model);
  if (!filter) {
    return all;
  }
  return all.filter((conduit) => matchesConduitType(conduit, filter));
}

/** 至少有一个指定材质预设的品牌（材质缺省时返回全部）。 */
function brandsFor(filter?: ConduitType): BenderBrand[] {
  const all = listPresetBrands();
  if (!filter) {
    return all;
  }
  return all.filter((brand) => modelsFor(brand, filter).length > 0);
}

function SectionLabel({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text
      style={{
        color: theme.colors.textSecondary,
        fontSize: 11.5,
        fontWeight: '700',
        letterSpacing: 0.6,
        textTransform: 'uppercase',
        marginTop: 12,
        marginBottom: 6,
      }}
    >
      {children}
    </Text>
  );
}

function CompactChip({
  title,
  selected,
  onPress,
}: {
  title: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.optionChip,
        {
          borderRadius: theme.radii.chip,
          backgroundColor: selected ? c.controlAccent : c.chipBackground,
          borderColor: selected ? c.controlAccent : c.chipBorder,
          opacity: pressed && !selected ? 0.85 : 1,
        },
      ]}
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={{
          color: selected ? c.onControlAccent : c.textPrimary,
          fontSize: 13,
          fontWeight: selected ? '700' : '600',
          fontVariant: ['tabular-nums'],
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}

export default function BenderPicker({
  spec,
  customSpecs,
  onChange,
  onCreateCustom,
  allowCustom = true,
  onUnlockPro,
  conduitTypeFilter,
  startCustom = false,
}: BenderPickerProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const { unit } = useUnitSystem();
  const { access } = useProAccess();
  const { activeProfile } = useBenderProfiles();
  const createMode = resolveCustomCreateMode(access, onUnlockPro !== undefined);
  const [activeBrand, setActiveBrand] = useState<BenderBrand>(startCustom ? 'Custom' : spec.brand);
  /** 默认折叠为摘要行：选择器纵向太占空间，输入框应首屏可见 */
  const [expanded, setExpanded] = useState(startCustom);
  const [customName, setCustomName] = useState('');
  const [customR, setCustomR] = useState('');
  const [customTakeUp, setCustomTakeUp] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);

  // 外部选中规格变化时（如历史回填），tab 跟随切换
  useEffect(() => {
    if (!startCustom) setActiveBrand(spec.brand);
  }, [spec.brand, startCustom]);

  const brand: BenderBrand = activeBrand;
  const presetBrands = brandsFor(conduitTypeFilter);
  const presetModels = modelsFor(brand, conduitTypeFilter);
  const presetConduits = conduitsFor(brand, spec.model, conduitTypeFilter);
  const brands: BenderBrand[] = allowCustom
    ? [...presetBrands, 'Custom']
    : [...presetBrands];

  const handleBrandPress = (next: BenderBrand) => {
    setActiveBrand(next);
    if (next === 'Custom') {
      return;
    }
    const model = modelsFor(next, conduitTypeFilter)[0];
    const conduit = model
      ? conduitsFor(next, model, conduitTypeFilter)[0]
      : undefined;
    const found =
      model && conduit ? findBenderSpec(next, model, conduit) : undefined;
    if (found) {
      onChange(found);
    }
  };

  const handleModelPress = (model: string) => {
    if (brand === 'Custom') {
      return;
    }
    const conduit = conduitsFor(brand, model, conduitTypeFilter)[0];
    const found = conduit ? findBenderSpec(brand, model, conduit) : undefined;
    if (found) {
      onChange(found);
    }
  };

  const handleConduitPress = (conduit: string) => {
    if (brand === 'Custom') {
      return;
    }
    const found = findBenderSpec(brand, spec.model, conduit);
    if (found) {
      onChange(found);
    }
  };

  const handleSaveCustom = () => {
    // 防御性检查：锁定态不允许创建（UI 已 gate，这里兜底）。
    if (access !== 'unlocked') {
      return;
    }
    const created = createCustomSpec(
      customName,
      Number(normalizeDecimalSeparator(customR.trim())),
      Number(normalizeDecimalSeparator(customTakeUp.trim())),
    );
    if (!created) {
      setCustomError(t('benderPicker.customError'));
      return;
    }
    setCustomError(null);
    setCustomName('');
    setCustomR('');
    setCustomTakeUp('');
    onCreateCustom(created);
  };

  const specCaption = isHookDatum(spec)
    ? t('benderPicker.specCaptionHook', {
        r: formatNum(spec.centerlineRadius),
        takeUp: formatNum(spec.takeUp),
      })
    : t('benderPicker.specCaption', {
        r: formatNum(spec.centerlineRadius),
        takeUp: formatNum(spec.takeUp),
      });

  const rippleColor = theme.colors.pressFeedback;

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          expanded ? t('benderPicker.collapseA11y') : t('benderPicker.expandA11y')
        }
        onPress={() => setExpanded((value) => !value)}
        android_ripple={{ color: rippleColor }}
        style={({ pressed }) => [
          styles.summaryRow,
          {
            borderRadius: theme.radius,
            opacity: pressed && Platform.OS !== 'android' ? 0.96 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.summaryIconBox,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.chip,
            },
          ]}
        >
          <WrenchIcon size={16} color={theme.colors.accentText} />
        </View>
        <View style={styles.summaryText}>
          <Text
            style={{
              color: theme.colors.textSecondary,
              fontSize: 11.5,
            }}
          >
            {t('calc.bender')}
          </Text>
          <Text
            numberOfLines={1}
            style={{
              color: theme.colors.textPrimary,
              fontSize: theme.fontSize.body,
              fontWeight: theme.fontWeight.semibold,
              marginTop: 2,
            }}
          >
            {displaySpecName(spec)}
          </Text>
          <Text
            style={{
              color: theme.colors.textSecondary,
              fontSize: theme.fontSize.secondary,
              marginTop: 2,
              fontVariant: ['tabular-nums'],
            }}
          >
            {specCaption}
          </Text>
          {activeProfile.source !== 'standard' &&
          (Math.abs(activeProfile.calibrationOffset) > 1e-6 ||
            (activeProfile.actualDeduct !== null &&
              Math.abs(activeProfile.actualDeduct - (activeProfile.nominalDeduct ?? activeProfile.takeUp)) > 1e-6)) ? (
            <Text
              style={{
                color: theme.colors.accentText,
                fontSize: 12,
                fontWeight: '600',
                marginTop: 2,
                fontVariant: ['tabular-nums'],
              }}
            >
              {t('benderSheet.offsetNote', {
                nominal: formatLength(activeProfile.nominalDeduct ?? activeProfile.takeUp, unit),
                offset: formatSignedDelta(
                  Math.abs(activeProfile.calibrationOffset) > 1e-6
                    ? activeProfile.calibrationOffset
                    : (activeProfile.actualDeduct ?? activeProfile.takeUp) -
                        (activeProfile.nominalDeduct ?? activeProfile.takeUp),
                  unit,
                ),
              })}
            </Text>
          ) : null}
        </View>
        <View
          style={[
            styles.chevronBox,
            expanded ? null : { transform: [{ rotate: '-90deg' }] },
          ]}
        >
          <ChevronDownIcon size={18} color={theme.colors.textSecondary} />
        </View>
      </Pressable>

      {expanded ? (
        <View>
      <View style={styles.row}>
        {brands.map((value) => (
          <CompactChip
            key={value}
            title={value === 'Custom' ? t('tabs.myBender') : value}
            selected={brand === value}
            onPress={() => handleBrandPress(value)}
          />
        ))}
      </View>

      {brand !== 'Custom' ? (
        <View>
          <SectionLabel>{t('benderPicker.modelLabel')}</SectionLabel>
          <View style={styles.row}>
            {presetModels.map((model) => (
              <CompactChip
                key={model}
                title={model}
                selected={spec.model === model}
                onPress={() => handleModelPress(model)}
              />
            ))}
          </View>
          <SectionLabel>{t('table.conduitSize')}</SectionLabel>
          <View style={styles.row}>
            {presetConduits.map((conduit) => (
              <CompactChip
                key={conduit}
                title={conduit}
                selected={spec.conduit === conduit}
                onPress={() => handleConduitPress(conduit)}
              />
            ))}
          </View>
        </View>
      ) : (
        <View>
          {customSpecs.length > 0 ? (
            <View>
              <SectionLabel>{t('benderPicker.myBendersLabel')}</SectionLabel>
              <View style={styles.row}>
                {customSpecs.map((custom) => (
                  <CompactChip
                    key={custom.customName ?? custom.conduit}
                    title={displaySpecName(custom)}
                    selected={
                      spec.brand === 'Custom' &&
                      (spec.customName ?? spec.conduit) ===
                        (custom.customName ?? custom.conduit)
                    }
                    onPress={() => onChange(custom)}
                  />
                ))}
              </View>
            </View>
          ) : null}
          {createMode === 'form' ? (
            <View>
          <SectionLabel>{t('benderPicker.createManuallyLabel')}</SectionLabel>
          <TextInput
            value={customName}
            onChangeText={setCustomName}
            placeholder={t('benderPicker.namePlaceholder')}
            placeholderTextColor={theme.colors.textSecondary}
            selectionColor={theme.colors.selection}
            cursorColor={theme.colors.accentText}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.input,
              {
                backgroundColor: theme.colors.background,
                borderColor: theme.colors.border,
                borderRadius: theme.radius,
                color: theme.colors.textPrimary,
                fontSize: theme.fontSize.body,
                paddingHorizontal: theme.spacing.md,
                paddingVertical: Platform.OS === 'android' ? 8 : 10,
              },
            ]}
          />
          <View style={styles.inlineRow}>
            <TextInput
              value={customR}
              onChangeText={setCustomR}
              placeholder={t('benderPicker.rPlaceholder')}
              placeholderTextColor={theme.colors.textSecondary}
              selectionColor={theme.colors.selection}
              cursorColor={theme.colors.accentText}
              keyboardType="decimal-pad"
              autoCapitalize="none"
              autoCorrect={false}
              style={[
                styles.input,
                styles.halfInput,
                {
                  backgroundColor: theme.colors.background,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radius,
                  color: theme.colors.textPrimary,
                  fontSize: theme.fontSize.body,
                  paddingHorizontal: theme.spacing.md,
                  paddingVertical: Platform.OS === 'android' ? 8 : 10,
                },
              ]}
            />
            <TextInput
              value={customTakeUp}
              onChangeText={setCustomTakeUp}
              placeholder={t('benderPicker.takeUpPlaceholder')}
              placeholderTextColor={theme.colors.textSecondary}
              selectionColor={theme.colors.selection}
              cursorColor={theme.colors.accentText}
              keyboardType="decimal-pad"
              autoCapitalize="none"
              autoCorrect={false}
              style={[
                styles.input,
                styles.halfInput,
                {
                  backgroundColor: theme.colors.background,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radius,
                  color: theme.colors.textPrimary,
                  fontSize: theme.fontSize.body,
                  paddingHorizontal: theme.spacing.md,
                  paddingVertical: Platform.OS === 'android' ? 8 : 10,
                },
              ]}
            />
          </View>
          {customError ? (
            <Text
              style={{
                color: theme.colors.error,
                fontSize: theme.fontSize.secondary,
                marginTop: theme.spacing.xs,
              }}
            >
              {customError}
            </Text>
          ) : null}
          <View style={{ marginTop: theme.spacing.sm }}>
            <BigButton
              title={t('benderPicker.saveAndUse')}
              variant="secondary"
              onPress={handleSaveCustom}
            />
          </View>
            </View>
          ) : createMode === 'locked' ? (
            <View>
              <SectionLabel>{t('benderPicker.createManuallyLabel')}</SectionLabel>
              <Text
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: theme.fontSize.secondary,
                }}
              >
                {t('benderPicker.proOnlyNote')}
              </Text>
              <View style={{ marginTop: theme.spacing.sm }}>
                <BigButton title={t('benderPicker.unlockPro')} onPress={() => onUnlockPro?.()} />
              </View>
            </View>
          ) : null}
        </View>
      )}

      <Text
        style={{
          color: theme.colors.textSecondary,
          fontSize: theme.fontSize.secondary,
          marginTop: theme.spacing.sm,
          fontVariant: ['tabular-nums'],
        }}
      >
        {specCaption}
      </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingVertical: 8,
    paddingHorizontal: 4,
    gap: 10,
    overflow: 'hidden',
  },
  summaryIconBox: {
    width: 34,
    height: 34,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  summaryText: {
    flex: 1,
    minWidth: 0,
  },
  chevronBox: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  optionChip: {
    flexBasis: '30%',
    flexGrow: 1,
    minHeight: 44,
    paddingHorizontal: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
  },
  halfInput: {
    flex: 1,
  },
});
