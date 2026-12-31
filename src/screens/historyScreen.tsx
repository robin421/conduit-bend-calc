import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';

import BigButton from '../components/bigButton';
import Card from '../components/card';
import JobReminderChip from '../components/jobReminderChip';
import { CheckIcon, CloseIcon, CopyIcon, SearchIcon } from '../components/toolIcons';
import { useI18n, type TranslationKey } from '../i18n';
import { isWideDesktopViewport, workspaceMaxWidth } from '../seo/calculatorNav';
import { showAppToast } from '../lib/appToast';
import { noticeIfHistoryBenderLocked } from '../lib/lockedBenderNotice';
import { copyToClipboard } from '../lib/clipboard';
import { trackGrowthEvent } from '../lib/growth';
import { keepMeasurementsTogether, localizeHistoryEntry } from '../lib/historyPresentation';
import { exportRecentHistory } from '../lib/proContinuation';
import {
  clearHistory,
  formatHistoryTime,
  getCachedHistory,
  loadHistory,
  subscribeHistory,
  HISTORY_LIMIT,
} from '../lib/history';
import {
  filterHistoryEntries,
  formatHistoryCopyText,
  type HistoryEntry,
  type HistoryKind,
} from '../lib/historyStore';
import { useUnitSystem } from '../lib/unitStore';
import { useProAccess } from '../lib/proStore';
import { openPaywallFromTab } from '../navigation/openPaywall';
import type { RootTabParamList } from '../navigation/rootTabs';
import { useTheme } from '../theme';

type Props = BottomTabScreenProps<RootTabParamList, 'History'>;

const FREE_HISTORY_LIMIT = 10;
const NO_ENTRIES: HistoryEntry[] = [];

const KIND_FILTERS: ReadonlyArray<{ key: HistoryKind | 'all'; labelKey: TranslationKey }> = [
  { key: 'all', labelKey: 'history.filterAll' },
  { key: 'offset', labelKey: 'workbench.strip.offset' },
  { key: 'stub', labelKey: 'workbench.strip.stub' },
  { key: 'threePointSaddle', labelKey: 'workbench.strip.saddle3' },
  { key: 'fourPointSaddle', labelKey: 'workbench.strip.saddle4' },
  { key: 'rollingOffset', labelKey: 'workbench.strip.rolling' },
  { key: 'kicked90', labelKey: 'workbench.strip.kicked90' },
];

function historyKindToRoute(kind: HistoryEntry['kind'] | undefined): string {
  switch (kind) {
    case 'stub':
      return 'Stub';
    case 'threePointSaddle':
      return 'ThreePointSaddle';
    case 'fourPointSaddle':
      return 'FourPointSaddle';
    case 'rollingOffset':
      return 'RollingOffset';
    case 'kicked90':
      return 'Kicked90';
    case 'offset':
    default:
      return 'Offset';
  }
}

export default function HistoryScreen({ navigation }: Props) {
  const theme = useTheme();
  const { t, lang } = useI18n();
  const { width } = useWindowDimensions();
  const isWideWeb = Platform.OS === 'web' && isWideDesktopViewport(width);
  const maxWidth = isWideWeb ? workspaceMaxWidth(width) : 720;
  const isFocused = useIsFocused();
  const { access } = useProAccess();
  const { setUnit } = useUnitSystem();
  // null = 还没读完，不能先当成“没有记录”画出空状态。
  const [loadedEntries, setEntries] = useState<HistoryEntry[] | null>(getCachedHistory);
  const entries = useMemo(
    () => loadedEntries?.map(entry => localizeHistoryEntry(entry, lang)) ?? NO_ENTRIES,
    [loadedEntries, lang],
  );
  const [kindFilter, setKindFilter] = useState<HistoryKind | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const accessibleEntries = useMemo(
    () => (access === 'unlocked' ? entries : entries.slice(0, FREE_HISTORY_LIMIT)),
    [access, entries],
  );
  const visibleEntries = useMemo(
    () => filterHistoryEntries(accessibleEntries, { kind: kindFilter, query: searchQuery }),
    [accessibleEntries, kindFilter, searchQuery],
  );
  const hasHiddenEntries = access === 'locked' && entries.length > FREE_HISTORY_LIMIT;

  // 在别的页面算出新结果时就更新好，切回来不会先看到旧列表再插入一条。
  useEffect(() => subscribeHistory(setEntries), []);

  useEffect(() => {
    if (!isFocused) {
      return;
    }
    let active = true;
    void loadHistory()
      .then((list) => {
        if (active) {
          setEntries(list);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isFocused]);

  const handleClear = useCallback(() => {
    if (Platform.OS === 'web') {
      const confirmed =
        typeof window !== 'undefined' && typeof window.confirm === 'function'
          ? window.confirm(t('history.clearConfirm'))
          : true;
      if (confirmed) {
        void clearHistory()
          .then(() => setEntries([]))
          .catch(() => undefined);
      }
      return;
    }
    Alert.alert(t('history.clearTitle'), t('history.clearConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('history.clear'),
        style: 'destructive',
        onPress: () => {
          void clearHistory()
            .then(() => setEntries([]))
            .catch(() => undefined);
        },
      },
    ]);
  }, [t]);

  const handleExport = useCallback(() => {
    if (access === 'locked') {
      openPaywallFromTab(navigation, { triggerSource: 'history_export', intent: { kind: 'export' } });
      return;
    }
    void exportRecentHistory(() => navigation.isFocused()).catch((error) => {
      if (!navigation.isFocused()) return;
      const message = error instanceof Error ? error.message : t('history.tryAgain');
      if (Platform.OS === 'web') {
        showAppToast(t('history.exportErrorToast', { message }));
      } else {
        Alert.alert(t('history.exportErrorTitle'), message);
      }
    });
  }, [access, entries, navigation, t]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () =>
        entries.length > 0 ? (
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              onPress={handleExport}
              hitSlop={8}
              android_ripple={{ color: theme.colors.pressFeedback, borderless: true }}
              style={styles.headerButton}
            >
              <Text style={[styles.headerButtonText, { color: theme.colors.accent, fontFamily: theme.fonts.sans }]}>
                {t('history.export')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={handleClear}
              hitSlop={8}
              android_ripple={{ color: theme.colors.pressFeedback, borderless: true }}
              style={styles.headerButton}
            >
              <Text style={[styles.headerButtonText, { color: 'rgba(255,255,255,0.86)', fontFamily: theme.fonts.sans }]}>
                {t('history.clear')}
              </Text>
            </Pressable>
          </View>
        ) : null,
    });
  }, [
    entries.length,
    handleClear,
    handleExport,
    navigation,
    t,
    theme.colors.accent,
    theme.colors.pressFeedback,
    theme.colors.textSecondary,
  ]);

  const handlePress = useCallback(
    (entry: HistoryEntry) => {
      const backfill = entry.params;
      const unitMode = backfill.unit ?? 'fractional';
      trackGrowthEvent('history_item_reused', {
        source: 'history_tab',
        bend_type: entry.kind,
        unit_system: unitMode,
      });
      setUnit(unitMode);
      noticeIfHistoryBenderLocked(backfill.specKey);
      switch (entry.kind) {
        case 'offset':
          navigation.navigate('CalcHome', {
            screen: 'Offset',
            params: { backfill },
          });
          break;
        case 'stub':
          navigation.navigate('CalcHome', {
            screen: 'Stub',
            params: { backfill },
          });
          break;
        case 'threePointSaddle':
          navigation.navigate('CalcHome', {
            screen: 'ThreePointSaddle',
            params: { backfill },
          });
          break;
        case 'fourPointSaddle':
          navigation.navigate('CalcHome', {
            screen: 'FourPointSaddle',
            params: { backfill },
          });
          break;
        case 'rollingOffset':
          navigation.navigate('CalcHome', {
            screen: 'RollingOffset',
            params: { backfill },
          });
          break;
        case 'kicked90':
          navigation.navigate('CalcHome', {
            screen: 'Kicked90',
            params: { backfill },
          });
          break;
      }
    },
    [navigation, setUnit],
  );

  const handleCopyEntry = useCallback(
    async (item: HistoryEntry) => {
      const ok = await copyToClipboard(formatHistoryCopyText(item), {
        source: 'history',
        toolName: item.kind,
      });
      if (ok) {
        setCopiedId(item.id);
        showAppToast(t('common.copied'));
        setTimeout(() => {
          setCopiedId((cur) => (cur === item.id ? null : cur));
        }, 1600);
      } else {
        showAppToast(t('common.copyFailed'));
      }
    },
    [t],
  );

  const renderItem = useCallback(
    ({ item }: { item: HistoryEntry }) => (
      <Card
        accessibilityRole="button"
        onPress={() => handlePress(item)}
        style={[styles.itemCard, isWideWeb ? styles.wideItemCard : null]}
      >
        <View style={styles.itemHeader}>
          <View style={styles.itemTitleRow}>
            <Text
              style={{
                color: theme.colors.textPrimary,
                fontFamily: theme.fonts.sans,
                fontSize: 15,
                fontWeight: '700',
                flexShrink: 1,
              }}
            >
              {item.title}
            </Text>
            <Text
              numberOfLines={1}
              style={{
                color: theme.colors.textSecondary,
                fontFamily: theme.fonts.mono,
                fontSize: 11.5,
                fontVariant: ['tabular-nums'],
                flexShrink: 0,
              }}
            >
              {formatHistoryTime(item.timestamp)}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('history.copyA11y')}
            onPress={(event) => {
              event?.stopPropagation?.();
              void handleCopyEntry(item);
            }}
            hitSlop={8}
            style={({ pressed }) => [
              styles.copyItemBtn,
              {
                borderColor: theme.colors.border,
                backgroundColor: pressed ? theme.colors.pressFeedback : theme.colors.background,
              },
            ]}
          >
            {copiedId === item.id ? (
              <CheckIcon size={14} color={theme.colors.feasibleText} />
            ) : (
              <CopyIcon size={14} color={theme.colors.textSecondary} />
            )}
          </Pressable>
        </View>
        <Text
          style={{
            color: theme.colors.textSecondary,
            fontFamily: theme.fonts.sans,
            fontSize: theme.fontSize.secondary,
            marginTop: theme.spacing.xs,
            fontVariant: ['tabular-nums'],
          }}
        >
          {keepMeasurementsTogether(item.inputSummary)}
        </Text>
        <View style={styles.itemBottomRow}>
          <View style={styles.resultParts}>
            {item.resultSummary.split(' · ').map((part, index) => (
              <Text
                key={index}
                style={[styles.resultPart, { color: theme.colors.primaryText, fontFamily: theme.fonts.mono }]}
              >
                {keepMeasurementsTogether(part)}
              </Text>
            ))}
          </View>
          <Text
            style={{
              color: theme.colors.accentText,
              fontFamily: theme.fonts.sans,
              fontSize: 11.5,
              fontWeight: '600',
            }}
          >
            {t('history.loadHint')}
          </Text>
        </View>
      </Card>
    ),
    [copiedId, handleCopyEntry, handlePress, isWideWeb, t, theme],
  );

  const renderFooter = useCallback(() => {
    if (!hasHiddenEntries) {
      return null;
    }
    const hiddenCount = Math.max(0, entries.length - FREE_HISTORY_LIMIT);
    return (
      <Card style={styles.historyLimitCard}>
        <View style={styles.historyLimitHeader}>
          <Text
            style={[
              styles.historyLimitTitle,
              {
                color: theme.colors.textPrimary,
                fontSize: theme.fontSize.body,
                fontWeight: theme.fontWeight.semibold,
                fontVariant: ['tabular-nums'],
              },
            ]}
          >
            {hiddenCount === 1
              ? t('history.limitHiddenTitleOne', { count: entries.length })
              : t('history.limitHiddenTitleMany', { count: entries.length, hidden: hiddenCount })}
          </Text>
          <Text
            style={[
              styles.historyLimitSubtitle,
              {
                color: theme.colors.textSecondary,
                fontSize: theme.fontSize.secondary,
                marginTop: theme.spacing.xs,
              },
            ]}
          >
            {t('history.limitSubtitle', { limit: HISTORY_LIMIT })}
          </Text>
        </View>
        <View style={{ marginTop: theme.spacing.md }}>
          <BigButton
            title={t('history.limitCta', { limit: HISTORY_LIMIT })}
            variant="primary"
            onPress={() => {
              openPaywallFromTab(navigation, { triggerSource: 'history_limit', intent: { kind: 'history' } });
            }}
          />
        </View>
      </Card>
    );
  }, [entries.length, hasHiddenEntries, navigation, t, theme]);

  const availableKinds = useMemo(
    () => new Set(accessibleEntries.map((e) => e.kind)),
    [accessibleEntries],
  );

  const renderHeader = useCallback(() => {
    const latest = entries[0];
    const showFilterControls = entries.length > 2;
    return (
      <View style={{ gap: 8 }}>
        {Platform.OS === 'android' ? (
          <JobReminderChip
            route={historyKindToRoute(latest?.kind)}
            summary={latest ? `${latest.title}: ${latest.resultSummary}` : ''}
          />
        ) : null}
        {Platform.OS === 'web' && entries.length > 0 ? (
          <Card style={styles.webToolbarCard}>
            <Text
              style={{
                color: theme.colors.textSecondary,
                fontSize: theme.fontSize.secondary,
                fontWeight: theme.fontWeight.medium,
                fontVariant: ['tabular-nums'],
              }}
            >
              {entries.length === 1
                ? t('history.entryCountOne', { count: entries.length })
                : t('history.entryCountMany', { count: entries.length })}
            </Text>
            <View style={styles.webToolbarActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('history.export')}
                onPress={handleExport}
                style={({ pressed }) => [
                  styles.webActionButton,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: pressed ? theme.colors.pressFeedback : theme.colors.background,
                    borderRadius: theme.radius,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.webActionButtonText,
                    { color: theme.colors.accentText },
                  ]}
                >
                  {t('history.export')}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('history.clear')}
                onPress={handleClear}
                style={({ pressed }) => [
                  styles.webActionButton,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: pressed ? theme.colors.pressFeedback : theme.colors.background,
                    borderRadius: theme.radius,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.webActionButtonText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {t('history.clear')}
                </Text>
              </Pressable>
            </View>
          </Card>
        ) : null}
        {showFilterControls ? (
          <View style={{ gap: 6 }}>
            <View
              style={[
                styles.searchRow,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.chipBorder,
                  borderRadius: theme.radii.control,
                },
              ]}
            >
              <SearchIcon size={15} color={theme.colors.textSecondary} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder={t('history.searchPlaceholder')}
                placeholderTextColor={theme.colors.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel={t('history.searchPlaceholder')}
                style={[styles.searchInput, { color: theme.colors.textPrimary }]}
              />
              {searchQuery.trim() !== '' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('common.clear')}
                  onPress={() => setSearchQuery('')}
                  hitSlop={8}
                  style={styles.clearSearchBtn}
                >
                  <CloseIcon size={15} color={theme.colors.textSecondary} />
                </Pressable>
              ) : null}
            </View>
            {availableKinds.size > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterStrip}
              >
                {KIND_FILTERS.filter(
                  (f) => f.key === 'all' || availableKinds.has(f.key),
                ).map((f) => {
                  const selected = kindFilter === f.key;
                  return (
                    <Pressable
                      key={f.key}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => setKindFilter(f.key)}
                      style={[
                        styles.filterChip,
                        selected
                          ? {
                              backgroundColor: theme.colors.controlAccent,
                              borderColor: theme.colors.controlAccent,
                            }
                          : {
                              backgroundColor: theme.colors.chipBackground,
                              borderColor: theme.colors.chipBorder,
                            },
                      ]}
                    >
                      <Text
                        style={{
                          color: selected
                            ? theme.colors.onControlAccent
                            : theme.colors.textPrimary,
                          fontFamily: theme.fonts.sans,
                          fontSize: 12.5,
                          fontWeight: selected ? '700' : '600',
                        }}
                      >
                        {t(f.labelKey)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  }, [availableKinds, entries, handleClear, handleExport, kindFilter, searchQuery, t, theme]);

  if (loadedEntries === null) {
    return <View style={{ flex: 1, backgroundColor: theme.colors.background }} />;
  }

  if (entries.length === 0) {
    return (
      <View style={[styles.empty, { backgroundColor: theme.colors.background }]}>
        <View
          style={[
            styles.emptyIconCircle,
            {
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <Text style={[styles.emptyIcon, { color: theme.colors.textSecondary }]}>
            ↺
          </Text>
        </View>
        <Text
          style={{
            color: theme.colors.textPrimary,
            fontSize: theme.fontSize.body,
            fontWeight: theme.fontWeight.semibold,
            marginTop: theme.spacing.md,
          }}
        >
          {t('history.emptyTitle')}
        </Text>
        <Text
          style={{
            color: theme.colors.textSecondary,
            fontSize: theme.fontSize.secondary,
            marginTop: theme.spacing.xs,
            textAlign: 'center',
            maxWidth: 260,
          }}
        >
          {t('history.emptyBody')}
        </Text>
      </View>
    );
  }

  return (
    <FlatList
      key={isWideWeb ? 'wide-2' : 'narrow-1'}
      numColumns={isWideWeb ? 2 : 1}
      columnWrapperStyle={isWideWeb ? { gap: theme.spacing.sm } : undefined}
      style={{ backgroundColor: theme.colors.background }}
      contentContainerStyle={[
        styles.listContent,
        {
          maxWidth,
          padding: isWideWeb ? 24 : theme.spacing.md,
          gap: theme.spacing.sm,
        },
      ]}
      data={visibleEntries}
      keyExtractor={(item) => item.id}
      renderItem={renderItem}
      // 传元素而不是函数：函数每次都算新组件，搜索框会在输入时被重建、丢焦点。
      ListHeaderComponent={renderHeader()}
      ListEmptyComponent={
        <Text
          style={{
            color: theme.colors.textSecondary,
            fontSize: theme.fontSize.secondary,
            textAlign: 'center',
            paddingVertical: 28,
          }}
        >
          {t('history.noFilterMatch')}
        </Text>
      }
      ListFooterComponent={renderFooter()}
    />
  );
}

const styles = StyleSheet.create({
  listContent: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  itemCard: {
    gap: 0,
    padding: 12,
    borderRadius: 10,
  },
  wideItemCard: {
    flex: 1,
    minWidth: 0,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemTitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: 8,
    rowGap: 2,
    flex: 1,
    minWidth: 0,
  },
  copyItemBtn: {
    width: 30,
    height: 30,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultParts: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 14,
    rowGap: 3,
  },
  resultPart: {
    maxWidth: '100%',
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  itemBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 10,
    minHeight: 40,
    gap: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 6,
    minWidth: 0,
  },
  clearSearchBtn: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterStrip: {
    gap: 6,
    paddingVertical: 2,
  },
  filterChip: {
    minHeight: 32,
    minWidth: 46,
    paddingHorizontal: 13,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  headerButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    overflow: 'hidden',
  },
  headerButtonText: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  webToolbarCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  webToolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  webActionButton: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  webActionButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  historyLimitCard: {
    marginTop: 8,
    padding: 16,
  },
  historyLimitHeader: {
    alignItems: 'flex-start',
  },
  historyLimitTitle: {
    fontWeight: '700',
  },
  historyLimitSubtitle: {
    lineHeight: 18,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: Platform.OS === 'android' ? 1 : StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIcon: {
    fontSize: 28,
  },
});
