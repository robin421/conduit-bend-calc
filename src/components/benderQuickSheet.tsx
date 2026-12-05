import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  displaySpecName,
  isHookDatum,
  specKey,
} from '../calculators/geometry/benderSpecs';
import type { BenderSpec } from '../constants';
import { useI18n } from '../i18n';
import { useBenderProfiles } from '../lib/benderProfileStore';
import { trackGrowthEvent } from '../lib/growth';
import { useReviewModalGuard } from '../lib/inAppReview';
import { useProAccess } from '../lib/proStore';
import { profileToSpec, type ConduitType } from '../lib/profile';
import { formatLength } from '../lib/units';
import { useUnitSystem } from '../lib/unitStore';
import { useTheme } from '../theme';
import {
  conduitTypeFromSpec,
  extractTradeSize,
  filterPresetSpecs,
  listTradeSizesForMaterial,
} from './benderQuickSheetHelpers';
import { CheckIcon, ChevronRightIcon, CloseIcon } from './toolIcons';

interface BenderQuickSheetProps {
  visible: boolean;
  source?: 'workbench_sheet' | 'settings_sheet';
  onClose: () => void;
  onOpenDialIn: () => void;
  onOpenCustom: () => void;
}

const MATERIALS: readonly { key: ConduitType; label: string }[] = [
  { key: 'EMT', label: 'EMT' },
  { key: 'Rigid', label: 'Rigid / IMC' },
];

/**
 * 全局弯管器快捷设置 Bottom Sheet（对照 Stitch Active Bender Setup）：
 * - 2 步切换管材（EMT / Rigid）+ 管径（1/2"–2"）+ 预设或已校准档案，不离开当前计算器；
 * - 底部克制单行入口前往 Dial In My Bender / Custom Bender。
 */
export default function BenderQuickSheet({
  visible,
  source = 'workbench_sheet',
  onClose,
  onOpenDialIn,
  onOpenCustom,
}: BenderQuickSheetProps) {
  useReviewModalGuard(visible);
  const theme = useTheme();
  const { t } = useI18n();
  const { unit } = useUnitSystem();
  const { access } = useProAccess();
  const { activeProfile, userProfiles, setActive } = useBenderProfiles();
  const currentSpec = useMemo(() => profileToSpec(activeProfile), [activeProfile]);

  const [material, setMaterial] = useState<ConduitType>(() =>
    conduitTypeFromSpec(currentSpec),
  );
  const [tradeSize, setTradeSize] = useState<string>(
    () => extractTradeSize(currentSpec.conduit) ?? '1/2"',
  );

  useEffect(() => {
    if (!visible) return;
    const nextMat = conduitTypeFromSpec(currentSpec);
    const sizes = listTradeSizesForMaterial(nextMat);
    const currentSize = extractTradeSize(currentSpec.conduit);
    setMaterial(nextMat);
    setTradeSize(currentSize && sizes.includes(currentSize) ? currentSize : (sizes[0] ?? '1/2"'));
  }, [visible, currentSpec]);

  const sizes = useMemo(() => listTradeSizesForMaterial(material), [material]);
  const presets = useMemo(
    () => filterPresetSpecs(material, tradeSize),
    [material, tradeSize],
  );
  const activeKey = specKey(currentSpec);

  const handleMaterialPress = (next: ConduitType) => {
    setMaterial(next);
    const available = listTradeSizesForMaterial(next);
    if (!available.includes(tradeSize)) {
      setTradeSize(available[0] ?? '1/2"');
    }
  };

  const handleSelectSpec = (nextSpec: BenderSpec) => {
    // 通过 standard profile ID 或 spec 值选中
    const { selectSpecByValue } = require('../lib/benderProfileStore') as {
      selectSpecByValue: (s: BenderSpec) => void;
    };
    selectSpecByValue(nextSpec);
    trackGrowthEvent('bender_changed', {
      source,
      mode: conduitTypeFromSpec(nextSpec),
      action: 'preset',
    });
    onClose();
  };

  const handleSelectUserProfile = (id: string) => {
    const chosen = userProfiles.find((p) => p.id === id);
    setActive(id);
    trackGrowthEvent('bender_changed', {
      source,
      mode: chosen ? conduitTypeFromSpec(profileToSpec(chosen)) : material,
      action: chosen?.source === 'calibrated' ? 'calibrated' : 'custom',
    });
    onClose();
  };

  const formatSpecCaption = (spec: BenderSpec): string => {
    const datum = isHookDatum(spec)
      ? t('benderSheet.datumHook')
      : t('benderSheet.datumArrow');
    return t('benderSheet.specLine', {
      takeUp: formatLength(spec.takeUp, unit),
      radius: formatLength(spec.centerlineRadius, unit),
      datum,
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdropWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('workbench.closeDiagram')}
          style={styles.backdrop}
          onPress={onClose}
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.colors.textPrimary }]}>
              {t('benderSheet.title')}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('workbench.closeDiagram')}
              onPress={onClose}
              hitSlop={8}
              style={styles.closeBtn}
            >
              <CloseIcon size={20} color={theme.colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            {/* 材质 */}
            <Text style={[styles.sectionLabel, { color: theme.colors.textSecondary }]}>
              {t('benderSheet.conduitMaterial')}
            </Text>
            <View
              style={[
                styles.segmentTrack,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              {MATERIALS.map((opt) => {
                const selected = material === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => handleMaterialPress(opt.key)}
                    style={[
                      styles.segmentItem,
                      selected
                        ? {
                            backgroundColor:
                              theme.scheme === 'dark'
                                ? theme.colors.controlAccent
                                : theme.colors.primary,
                          }
                        : null,
                    ]}
                  >
                    <Text
                      style={{
                        color: selected
                          ? theme.scheme === 'dark'
                            ? theme.colors.onControlAccent
                            : theme.colors.onPrimary
                          : theme.colors.textPrimary,
                        fontSize: 14,
                        fontWeight: '600',
                      }}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* 管径快选 */}
            <Text style={[styles.sectionLabel, { color: theme.colors.textSecondary, marginTop: 14 }]}>
              {t('benderSheet.tradeSize')}
            </Text>
            <View style={styles.sizeRow}>
              {sizes.map((sz) => {
                const selected = tradeSize === sz;
                return (
                  <Pressable
                    key={sz}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setTradeSize(sz)}
                    style={[
                      styles.sizeChip,
                      {
                        backgroundColor: selected
                          ? theme.scheme === 'dark'
                            ? theme.colors.controlAccent
                            : `${theme.colors.accent}2E`
                          : theme.colors.chipBackground,
                        borderColor: selected
                          ? theme.colors.accent
                          : theme.colors.chipBorder,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color:
                          selected && theme.scheme === 'dark'
                            ? theme.colors.onControlAccent
                            : theme.colors.textPrimary,
                        fontSize: 13,
                        fontWeight: selected ? '700' : '600',
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {sz}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* 匹配的预设弯管器 */}
            <Text style={[styles.sectionLabel, { color: theme.colors.textSecondary, marginTop: 14 }]}>
              {t('benderSheet.benderModel')}
            </Text>
            <View
              style={[
                styles.modelList,
                { borderColor: theme.colors.border, backgroundColor: theme.colors.background },
              ]}
            >
              {presets.map((item, idx) => {
                const selected = activeProfile.source === 'standard' && specKey(item) === activeKey;
                return (
                  <Pressable
                    key={specKey(item)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => handleSelectSpec(item)}
                    style={[
                      styles.modelRow,
                      idx > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border } : null,
                      selected
                        ? {
                            backgroundColor:
                              theme.scheme === 'dark'
                                ? `${theme.colors.accent}1F`
                                : `${theme.colors.accent}24`,
                          }
                        : { backgroundColor: theme.colors.card },
                    ]}
                  >
                    <View style={styles.modelTextWrap}>
                      <Text
                        numberOfLines={1}
                        style={{
                          color: theme.colors.textPrimary,
                          fontSize: 15,
                          fontWeight: '600',
                        }}
                      >
                        {displaySpecName(item)}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{
                          color: theme.colors.textSecondary,
                          fontSize: 12,
                          marginTop: 2,
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {formatSpecCaption(item)}
                      </Text>
                    </View>
                    {selected ? (
                      <CheckIcon size={18} color={theme.colors.accentText} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            {/* 用户已保存的校准/自定义弯管器档案 */}
            {userProfiles.length > 0 ? (
              <>
                <Text style={[styles.sectionLabel, { color: theme.colors.textSecondary, marginTop: 14 }]}>
                  {t('benderSheet.myBenders')}
                </Text>
                <View
                  style={[
                    styles.modelList,
                    { borderColor: theme.colors.border, backgroundColor: theme.colors.background },
                  ]}
                >
                  {userProfiles.map((prof, idx) => {
                    const selected = activeProfile.id === prof.id;
                    const profSpec = profileToSpec(prof);
                    return (
                      <Pressable
                        key={prof.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => handleSelectUserProfile(prof.id)}
                        style={[
                          styles.modelRow,
                          idx > 0
                            ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border }
                            : null,
                          selected
                            ? {
                                backgroundColor:
                                  theme.scheme === 'dark'
                                    ? `${theme.colors.accent}1F`
                                    : `${theme.colors.accent}24`,
                              }
                            : { backgroundColor: theme.colors.card },
                        ]}
                      >
                        <View style={styles.modelTextWrap}>
                          <View style={styles.nameBadgeRow}>
                            <Text
                              numberOfLines={1}
                              style={{
                                color: theme.colors.textPrimary,
                                fontSize: 15,
                                fontWeight: '600',
                              }}
                            >
                              {prof.name}
                            </Text>
                            {prof.source === 'calibrated' ? (
                              <View
                                style={[
                                  styles.miniBadge,
                                  { backgroundColor: theme.colors.feasibleBg, borderColor: theme.colors.feasibleBorder },
                                ]}
                              >
                                <Text style={{ color: theme.colors.feasibleText, fontSize: 10, fontWeight: '700' }}>
                                  {t('benderSheet.calibratedBadge')}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          <Text
                            numberOfLines={1}
                            style={{
                              color: theme.colors.textSecondary,
                              fontSize: 12,
                              marginTop: 2,
                              fontVariant: ['tabular-nums'],
                            }}
                          >
                            {formatSpecCaption(profSpec)}
                          </Text>
                        </View>
                        {selected ? (
                          <CheckIcon size={18} color={theme.colors.accentText} />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}

            {/* 底部克制入口：校准 & 自定义 */}
            <View style={[styles.footerDivider, { borderTopColor: theme.colors.border }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  onClose();
                  onOpenDialIn();
                }}
                style={styles.footerRow}
              >
                <Text style={{ color: theme.colors.textPrimary, fontSize: 14, fontWeight: '600', flex: 1 }}>
                  {t('benderSheet.dialInRow')}
                </Text>
                {access !== 'unlocked' ? (
                  <View style={[styles.proChip, { backgroundColor: theme.colors.primary }]}>
                    <Text style={{ color: theme.colors.accent, fontSize: 11, fontWeight: '700' }}>
                      {t('benderSheet.proBadge')}
                    </Text>
                  </View>
                ) : null}
                <ChevronRightIcon size={16} color={theme.colors.textSecondary} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  onClose();
                  onOpenCustom();
                }}
                style={styles.footerRow}
              >
                <Text style={{ color: theme.colors.textSecondary, fontSize: 13, fontWeight: '500', flex: 1 }}>
                  {t('benderSheet.customBenderRow')}
                </Text>
                <ChevronRightIcon size={16} color={theme.colors.textSecondary} />
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdropWrap: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(8, 15, 26, 0.56)',
  },
  sheet: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: Platform.OS === 'ios' ? 28 : 18,
    maxHeight: '82%',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  closeBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: 6,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 6,
  },
  segmentTrack: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 10,
    padding: 3,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    minHeight: 40,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  sizeChip: {
    minWidth: 50,
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1.25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modelList: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  modelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 10,
  },
  modelTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  nameBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniBadge: {
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  footerDivider: {
    marginTop: 14,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: 8,
  },
  proChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
});
