import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { initialWindowMetrics } from 'react-native-safe-area-context';

import {
  displaySpecName,
  isHookDatum,
  specKey,
} from '../calculators/geometry/benderSpecs';
import type { BenderSpec } from '../constants';
import { useI18n } from '../i18n';
import {
  resolveCustomBenderEntry,
  type BenderListEntryPoint,
} from '../lib/benderListEntry';
import { selectSpecByValue, useBenderProfiles } from '../lib/benderProfileStore';
import { trackGrowthEvent } from '../lib/growth';
import { useReviewModalGuard } from '../lib/inAppReview';
import { formatSignedDelta } from '../lib/pendingCalibrationDraftStore';
import { useProAccess } from '../lib/proStore';
import { profileToSpec, type BenderProfile, type ConduitType } from '../lib/profile';
import { formatLength } from '../lib/units';
import { useUnitSystem } from '../lib/unitStore';
import { useTheme } from '../theme';
import {
  conduitTypeFromSpec,
  extractTradeSize,
  filterPresetSpecs,
  formatCompactProfileLabel,
  listTradeSizesForMaterial,
  searchPresetSpecs,
  searchUserProfiles,
} from './benderQuickSheetHelpers';
import { CheckIcon, ChevronRightIcon, CloseIcon } from './toolIcons';

// 弹窗铺满全屏后要自己让出系统导航栏的高度；主窗口没有铺满，常规安全区读到的是 0。
const ANDROID_NAV_BAR = Platform.OS === 'android' ? (initialWindowMetrics?.insets.bottom ?? 0) : 0;

interface BenderQuickSheetProps {
  visible: boolean;
  source?: 'workbench_sheet' | 'settings_sheet';
  onClose: () => void;
  onOpenDialIn: () => void;
  onOpenCustom: () => void;
  /** 未购用户点"添加自己的弯管器"：直接打开付费页。 */
  onUnlockCustom: (entryPoint: BenderListEntryPoint) => void;
}

const MATERIALS: readonly { key: ConduitType; label: string }[] = [
  { key: 'EMT', label: 'EMT' },
  { key: 'Rigid', label: 'Rigid / IMC' },
];

/**
 * 全局弯管器快捷设置 Bottom Sheet（对照 Stitch Active Bender Setup）：
 * - 2 步切换管材（EMT / Rigid）+ 管径（1/2"–2"）+ 预设或已校准档案，不离开当前计算器；
 * - 搜索框下固定一行"添加自己的弯管器"；
 * - 底部克制单行入口前往 Dial In My Bender / Custom Bender。
 */
export default function BenderQuickSheet({
  visible,
  source = 'workbench_sheet',
  onClose,
  onOpenDialIn,
  onOpenCustom,
  onUnlockCustom,
}: BenderQuickSheetProps) {
  useReviewModalGuard(visible);
  const theme = useTheme();
  const { t } = useI18n();
  const { unit } = useUnitSystem();
  const { access } = useProAccess();
  const { activeProfile, userProfiles, recentProfiles, setActive } = useBenderProfiles();
  const currentSpec = useMemo(() => profileToSpec(activeProfile), [activeProfile]);

  const [material, setMaterial] = useState<ConduitType>(() =>
    conduitTypeFromSpec(currentSpec),
  );
  const [tradeSize, setTradeSize] = useState<string>(
    () => extractTradeSize(currentSpec.conduit) ?? '1/2"',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const activeKey = specKey(currentSpec);

  // 键盘会盖住列表下半部分；点过搜索框后在末尾多留一段，才能把最后几行滚上来。
  const { height: windowHeight } = useWindowDimensions();
  const [searchUsed, setSearchUsed] = useState(false);

  // 只在打开列表或换了弯管器时重置。内置弯管器对象每次渲染都是新的，
  // 依赖对象本身会让搜索词、管材和尺寸刚改就被弹回去。
  useEffect(() => {
    if (!visible) return;
    setSearchUsed(false);
    const nextMat = conduitTypeFromSpec(currentSpec);
    const sizes = listTradeSizesForMaterial(nextMat);
    const currentSize = extractTradeSize(currentSpec.conduit);
    setMaterial(nextMat);
    setTradeSize(currentSize && sizes.includes(currentSize) ? currentSize : (sizes[0] ?? '1/2"'));
    setSearchQuery('');
  }, [visible, activeKey]);

  const hasSearch = searchQuery.trim().length > 0;
  const sizes = useMemo(() => listTradeSizesForMaterial(material), [material]);
  const presets = useMemo(
    () => (hasSearch ? searchPresetSpecs(searchQuery) : filterPresetSpecs(material, tradeSize)),
    [hasSearch, material, searchQuery, tradeSize],
  );
  const filteredUserProfiles = useMemo(
    () => (hasSearch ? searchUserProfiles(userProfiles, searchQuery) : userProfiles),
    [hasSearch, searchQuery, userProfiles],
  );
  const hasNoResults = hasSearch && presets.length === 0 && filteredUserProfiles.length === 0;
  const addOwnEntry = resolveCustomBenderEntry({
    access,
    hasSearch,
    resultCount: presets.length + filteredUserProfiles.length,
  });

  // 每次打开列表，两个位置的入口各记一次曝光。
  const viewedEntriesRef = useRef(new Set<BenderListEntryPoint>());
  useEffect(() => {
    if (!visible) {
      viewedEntriesRef.current.clear();
      return;
    }
    // 打开时搜索词会被清空，第一眼看到的一定是固定行。
    const entryPoint = viewedEntriesRef.current.size === 0 ? 'bender_list' : addOwnEntry.entryPoint;
    if (viewedEntriesRef.current.has(entryPoint)) return;
    viewedEntriesRef.current.add(entryPoint);
    trackGrowthEvent('bender_custom_entry_viewed', {
      source,
      entry_point: entryPoint,
      action: addOwnEntry.target,
    });
  }, [visible, source, addOwnEntry.entryPoint, addOwnEntry.target]);

  const handleMaterialPress = (next: ConduitType) => {
    setMaterial(next);
    const available = listTradeSizesForMaterial(next);
    if (!available.includes(tradeSize)) {
      setTradeSize(available[0] ?? '1/2"');
    }
  };

  const handleSelectSpec = (nextSpec: BenderSpec) => {
    selectSpecByValue(nextSpec);
    trackGrowthEvent('bender_changed', {
      source,
      mode: conduitTypeFromSpec(nextSpec),
      action: 'preset',
    });
    onClose();
  };

  const handleSelectUserProfile = (id: string, chosenList: readonly BenderProfile[] = userProfiles) => {
    const chosen = chosenList.find((p) => p.id === id);
    setActive(id);
    trackGrowthEvent('bender_changed', {
      source,
      mode: chosen ? conduitTypeFromSpec(profileToSpec(chosen)) : material,
      action: chosen?.source === 'calibrated' ? 'calibrated' : chosen?.source === 'custom' ? 'custom' : 'preset',
    });
    onClose();
  };

  // 先换好下面的页面再收起弹窗；反过来会在弹窗滑到一半时露出原页面，随后突然换成新页面。
  const leaveTo = (open: () => void) => {
    open();
    requestAnimationFrame(() => requestAnimationFrame(onClose));
  };

  const handleAddOwnPress = () => {
    trackGrowthEvent('bender_custom_entry_tapped', {
      source,
      entry_point: addOwnEntry.entryPoint,
      action: addOwnEntry.target,
    });
    leaveTo(() => {
      if (addOwnEntry.target === 'form') {
        onOpenCustom();
      } else {
        onUnlockCustom(addOwnEntry.entryPoint);
      }
    });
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

  const formatProfileExtraNote = (prof: BenderProfile): string | null => {
    const hasOffset = Math.abs(prof.calibrationOffset) > 1e-6;
    const nominal = prof.nominalDeduct ?? prof.takeUp;
    const hasDeductDiff = prof.actualDeduct !== null && Math.abs(prof.actualDeduct - nominal) > 1e-6;
    if (!hasOffset && !hasDeductDiff) return null;
    const offsetStr = hasOffset ? formatSignedDelta(prof.calibrationOffset, unit) : formatSignedDelta((prof.actualDeduct ?? nominal) - nominal, unit);
    return t('benderSheet.offsetNote', {
      nominal: formatLength(nominal, unit),
      offset: offsetStr,
    });
  };

  const addOwnRow = (
    <Pressable
      accessibilityRole="button"
      onPress={handleAddOwnPress}
      style={({ pressed }) => [
        styles.addOwnRow,
        {
          backgroundColor: theme.colors.selection,
          borderColor: theme.colors.accentText,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text style={[styles.addOwnText, { color: theme.colors.textPrimary }]}>
        {t(addOwnEntry.labelKey)}
      </Text>
      <ChevronRightIcon size={16} color={theme.colors.accentText} />
    </Pressable>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      // 铺满全屏的弹窗不会随键盘缩短；否则键盘升起前下半屏会露出底下的页面，弹窗还会上跳。
      navigationBarTranslucent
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

          {/* 品牌 / 型号 / 管径快速搜索 */}
          <View
            style={[
              styles.searchBox,
              {
                backgroundColor: theme.colors.background,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              onFocus={() => setSearchUsed(true)}
              placeholder={t('benderSheet.searchPlaceholder')}
              placeholderTextColor={theme.colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={t('benderSheet.searchPlaceholder')}
              style={[styles.searchInput, { color: theme.colors.textPrimary }]}
            />
            {hasSearch ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('common.clear')}
                onPress={() => setSearchQuery('')}
                hitSlop={8}
                style={styles.searchClearBtn}
              >
                <CloseIcon size={15} color={theme.colors.textSecondary} />
              </Pressable>
            ) : null}
          </View>

          {/* 固定在搜索框下，不随列表滚动；搜不到时改由空结果里的同一入口承接 */}
          {addOwnEntry.entryPoint === 'bender_list' ? addOwnRow : null}

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.scrollContent,
              searchUsed ? { paddingBottom: windowHeight * 0.45 } : null,
            ]}
          >
            {/* 最近使用快捷切换（无搜索词时展示，1 tap 切换常用弯管器） */}
            {!hasSearch && recentProfiles.length > 0 ? (
              <View style={{ marginBottom: 12 }}>
                <Text style={[styles.sectionLabel, { color: theme.colors.textSecondary }]}>
                  {t('benderSheet.recent')}
                </Text>
                <View style={styles.sizeRow}>
                  {recentProfiles.slice(0, 3).map((prof) => (
                    <Pressable
                      key={prof.id}
                      accessibilityRole="button"
                      onPress={() => handleSelectUserProfile(prof.id, recentProfiles)}
                      style={[
                        styles.recentChip,
                        {
                          backgroundColor: theme.colors.chipBackground,
                          borderColor: theme.colors.chipBorder,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          color: theme.colors.textPrimary,
                          fontSize: 12.5,
                          fontWeight: '600',
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {formatCompactProfileLabel(prof)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {/* 材质 & 管径（无搜索词时展示；搜索时跨品牌/材质直出匹配结果） */}
            {!hasSearch ? (
              <>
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
              </>
            ) : null}

            {/* 匹配的预设弯管器 */}
            {presets.length > 0 ? (
              <>
                <Text style={[styles.sectionLabel, { color: theme.colors.textSecondary, marginTop: hasSearch ? 4 : 14 }]}>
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
                          <View style={styles.nameBadgeRow}>
                            <Text
                              numberOfLines={1}
                              style={{
                                color: theme.colors.textPrimary,
                                fontSize: 15,
                                fontWeight: '600',
                                flexShrink: 1,
                              }}
                            >
                              {displaySpecName(item)}
                            </Text>
                            <View
                              style={[
                                styles.miniBadge,
                                {
                                  backgroundColor: theme.colors.surfaceElevated,
                                  borderColor: theme.colors.border,
                                },
                              ]}
                            >
                              <Text style={{ color: theme.colors.textSecondary, fontSize: 10, fontWeight: '600' }}>
                                {t('benderSheet.factoryPresetBadge')}
                              </Text>
                            </View>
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
              </>
            ) : null}

            {/* 用户已保存的校准/自定义弯管器档案 */}
            {filteredUserProfiles.length > 0 ? (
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
                  {filteredUserProfiles.map((prof, idx) => {
                    const selected = activeProfile.id === prof.id;
                    const profSpec = profileToSpec(prof);
                    const extraNote = formatProfileExtraNote(prof);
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
                                flexShrink: 1,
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
                          {extraNote ? (
                            <Text
                              numberOfLines={1}
                              style={{
                                color: theme.colors.accentText,
                                fontSize: 11.5,
                                fontWeight: '600',
                                marginTop: 2,
                                fontVariant: ['tabular-nums'],
                              }}
                            >
                              {extraNote}
                            </Text>
                          ) : null}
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

            {hasNoResults ? (
              <>
                <Text
                  style={{
                    color: theme.colors.textSecondary,
                    fontSize: 13,
                    textAlign: 'center',
                    paddingTop: 4,
                    paddingBottom: 12,
                  }}
                >
                  {t('benderSheet.noResults')}
                </Text>
                {addOwnRow}
              </>
            ) : null}

            {/* 底部克制入口：校准 & 自定义 */}
            <View style={[styles.footerDivider, { borderTopColor: theme.colors.border }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => leaveTo(onOpenDialIn)}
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
                onPress={() => leaveTo(onOpenCustom)}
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
    paddingBottom: Platform.OS === 'ios' ? 28 : 18 + ANDROID_NAV_BAR,
    // 固定高度：换材质、换管径或搜索时结果有多有少，弹窗顶边不能跟着上下跳。
    height: '82%',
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
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    minHeight: 40,
    marginBottom: 12,
    gap: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 6,
    minWidth: 0,
  },
  searchClearBtn: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addOwnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderRadius: 10,
    gap: 8,
    marginBottom: 12,
  },
  addOwnText: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
  },
  recentChip: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
