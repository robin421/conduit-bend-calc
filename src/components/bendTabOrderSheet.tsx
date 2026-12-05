import type { ComponentType } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useI18n, type TranslationKey } from '../i18n';
import { showAppToast } from '../lib/appToast';
import {
  bendRouteToToolName,
  totalBendUsageCount,
} from '../lib/bendTabOrderCore';
import {
  applyUsageSortedOrder,
  moveBendTabByDelta,
  pinBendTabToPosition,
  resetBendTabOrderToDefault,
  useBendTabOrder,
} from '../lib/bendTabOrderStore';
import { trackGrowthEvent } from '../lib/growth';
import { useReviewModalGuard } from '../lib/inAppReview';
import type { BendWorkbenchRoute } from '../lib/lastBendStore';
import { useTheme } from '../theme';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CloseIcon,
  FourPointSaddleIcon,
  Kicked90Icon,
  OffsetIcon,
  PinTopIcon,
  RollingOffsetIcon,
  StubIcon,
  ThreePointSaddleIcon,
  type IconProps,
} from './toolIcons';

export interface BendTabMeta {
  route: BendWorkbenchRoute;
  labelKey: TranslationKey;
  Icon: ComponentType<IconProps>;
}

export const BEND_TAB_META: Record<BendWorkbenchRoute, BendTabMeta> = {
  Offset: {
    route: 'Offset',
    labelKey: 'workbench.strip.offset',
    Icon: OffsetIcon,
  },
  Stub: {
    route: 'Stub',
    labelKey: 'workbench.strip.stub',
    Icon: StubIcon,
  },
  ThreePointSaddle: {
    route: 'ThreePointSaddle',
    labelKey: 'workbench.strip.saddle3',
    Icon: ThreePointSaddleIcon,
  },
  FourPointSaddle: {
    route: 'FourPointSaddle',
    labelKey: 'workbench.strip.saddle4',
    Icon: FourPointSaddleIcon,
  },
  RollingOffset: {
    route: 'RollingOffset',
    labelKey: 'workbench.strip.rolling',
    Icon: RollingOffsetIcon,
  },
  Kicked90: {
    route: 'Kicked90',
    labelKey: 'workbench.strip.kicked90',
    Icon: Kicked90Icon,
  },
};

interface BendTabOrderSheetProps {
  visible: boolean;
  source: 'strip_button' | 'strip_long_press' | 'strip_banner' | 'settings';
  onClose: () => void;
}

/**
 * 顶部弯形 Tab 自定义排序 Bottom Sheet：
 * - 0 新增依赖，大触控 ↑ / ↓ / 置顶按钮，戴手套单手不误触；
 * - 展示真实使用频次与 Most used 标签，支持一键按使用频次重排或恢复默认。
 */
export default function BendTabOrderSheet({
  visible,
  source,
  onClose,
}: BendTabOrderSheetProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const { state } = useBendTabOrder();

  useReviewModalGuard(visible);

  const c = theme.colors;
  const maxUses = Math.max(
    0,
    ...state.order.map((route) => state.usageCounts[route] ?? 0),
  );
  const hasAnyUsage = totalBendUsageCount(state.usageCounts) > 0;

  const handleMove = (route: BendWorkbenchRoute, delta: -1 | 1) => {
    moveBendTabByDelta(route, delta);
    trackGrowthEvent('bend_tab_order_changed', {
      action: 'manual_move',
      source,
      tool_name: bendRouteToToolName(route),
    });
  };

  const handlePinFirst = (route: BendWorkbenchRoute) => {
    pinBendTabToPosition(route, 0);
    trackGrowthEvent('bend_tab_order_changed', {
      action: 'pin_first',
      source,
      tool_name: bendRouteToToolName(route),
    });
    showAppToast(t('tabOrder.toastUpdated'));
  };

  const handleSortByUsage = () => {
    applyUsageSortedOrder();
    trackGrowthEvent('bend_tab_order_changed', {
      action: 'auto_sort',
      source,
    });
    showAppToast(t('tabOrder.toastSorted'));
  };

  const handleReset = () => {
    resetBendTabOrderToDefault();
    trackGrowthEvent('bend_tab_order_changed', {
      action: 'reset_default',
      source,
    });
    showAppToast(t('tabOrder.toastReset'));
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
            { backgroundColor: c.card, borderColor: c.border },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: c.border }]} />
          <View style={styles.header}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.title, { color: c.textPrimary }]}>
                {t('tabOrder.title')}
              </Text>
              <Text style={[styles.subtitle, { color: c.textSecondary }]}>
                {t('tabOrder.subtitle')}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('workbench.closeDiagram')}
              onPress={onClose}
              hitSlop={8}
              style={styles.closeBtn}
            >
              <CloseIcon size={20} color={c.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
          >
            <View
              style={[
                styles.listCard,
                { borderColor: c.border, backgroundColor: c.background },
              ]}
            >
              {state.order.map((route, idx) => {
                const meta = BEND_TAB_META[route];
                const label = t(meta.labelKey);
                const count = state.usageCounts[route] ?? 0;
                const isTopUsed = maxUses >= 2 && count === maxUses;
                const isFirst = idx === 0;
                const isLast = idx === state.order.length - 1;
                const Icon = meta.Icon;

                return (
                  <View
                    key={route}
                    style={[
                      styles.row,
                      { backgroundColor: c.card },
                      idx > 0
                        ? {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: c.border,
                          }
                        : null,
                    ]}
                  >
                    <View
                      style={[
                        styles.rankBadge,
                        {
                          backgroundColor:
                            idx < 3
                              ? theme.scheme === 'dark'
                                ? `${c.accent}24`
                                : `${c.primary}12`
                              : c.surfaceElevated,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.rankText,
                          {
                            color:
                              idx < 3
                                ? theme.scheme === 'dark'
                                  ? c.accent
                                  : c.primaryText
                                : c.textSecondary,
                          },
                        ]}
                      >
                        {idx + 1}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.iconWrap,
                        {
                          backgroundColor: c.surfaceElevated,
                          borderColor: c.border,
                        },
                      ]}
                    >
                      <Icon size={17} color={c.primaryText} />
                    </View>

                    <View style={styles.nameCol}>
                      <Text
                        numberOfLines={1}
                        style={[styles.rowName, { color: c.textPrimary }]}
                      >
                        {label}
                      </Text>
                      <View style={styles.metaRow}>
                        {count > 0 ? (
                          <Text
                            style={[styles.usesText, { color: c.textSecondary }]}
                          >
                            {count === 1
                              ? t('tabOrder.usesOne')
                              : t('tabOrder.usesMany', { count })}
                          </Text>
                        ) : null}
                        {isTopUsed ? (
                          <View
                            style={[
                              styles.hotBadge,
                              {
                                backgroundColor: `${c.accent}26`,
                                borderColor: c.accent,
                              },
                            ]}
                          >
                            <Text
                              style={[styles.hotText, { color: c.accentText }]}
                            >
                              {t('tabOrder.mostUsed')}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>

                    <View style={styles.actions}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('tabOrder.pinFirstA11y', { name: label })}
                        disabled={isFirst}
                        onPress={() => handlePinFirst(route)}
                        style={({ pressed }) => [
                          styles.actionBtn,
                          {
                            backgroundColor: c.chipBackground,
                            borderColor: c.chipBorder,
                            opacity: isFirst ? 0.28 : pressed ? 0.72 : 1,
                          },
                        ]}
                      >
                        <PinTopIcon size={15} color={c.accentText} />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('tabOrder.moveUpA11y', { name: label })}
                        disabled={isFirst}
                        onPress={() => handleMove(route, -1)}
                        style={({ pressed }) => [
                          styles.actionBtn,
                          {
                            backgroundColor: c.chipBackground,
                            borderColor: c.chipBorder,
                            opacity: isFirst ? 0.28 : pressed ? 0.72 : 1,
                          },
                        ]}
                      >
                        <ArrowUpIcon size={15} color={c.textPrimary} />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('tabOrder.moveDownA11y', { name: label })}
                        disabled={isLast}
                        onPress={() => handleMove(route, 1)}
                        style={({ pressed }) => [
                          styles.actionBtn,
                          {
                            backgroundColor: c.chipBackground,
                            borderColor: c.chipBorder,
                            opacity: isLast ? 0.28 : pressed ? 0.72 : 1,
                          },
                        ]}
                      >
                        <ArrowDownIcon size={15} color={c.textPrimary} />
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>

            <View style={styles.footerBtns}>
              <Pressable
                accessibilityRole="button"
                disabled={!hasAnyUsage}
                onPress={handleSortByUsage}
                style={({ pressed }) => [
                  styles.footerBtn,
                  {
                    backgroundColor: hasAnyUsage
                      ? c.controlAccent
                      : c.surfaceElevated,
                    borderColor: hasAnyUsage ? c.controlAccent : c.border,
                    opacity: !hasAnyUsage ? 0.45 : pressed ? 0.82 : 1,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: hasAnyUsage ? c.onControlAccent : c.textSecondary,
                    fontSize: 13.5,
                    fontWeight: '700',
                  }}
                >
                  {t('tabOrder.sortByUsage')}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={handleReset}
                style={({ pressed }) => [
                  styles.footerBtn,
                  {
                    backgroundColor: c.chipBackground,
                    borderColor: c.chipBorder,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: c.textPrimary,
                    fontSize: 13.5,
                    fontWeight: '600',
                  }}
                >
                  {t('tabOrder.resetDefault')}
                </Text>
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
    maxHeight: '84%',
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
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12.5,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingBottom: 6,
    gap: 12,
  },
  listCard: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 9,
  },
  rankBadge: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameCol: {
    flex: 1,
    minWidth: 0,
  },
  rowName: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  usesText: {
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  hotBadge: {
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 0.5,
  },
  hotText: {
    fontSize: 10,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  actionBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  footerBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
