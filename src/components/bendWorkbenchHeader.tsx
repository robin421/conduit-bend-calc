import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '../i18n';
import { showAppToast } from '../lib/appToast';
import { benderListPaywallParams, consumeBenderListReopen } from '../lib/benderListEntry';
import { useBenderSpec } from '../lib/benderSpecStore';
import { bendRouteToToolName, evaluateReorderSuggestion } from '../lib/bendTabOrderCore';
import {
  dismissBendTabReorderPrompt,
  getCachedBendTabOrderState,
  pinBendTabToPosition,
  useBendTabOrder,
} from '../lib/bendTabOrderStore';
import { trackGrowthEvent } from '../lib/growth';
import { scheduleWorkbenchReviewCheck } from '../lib/inAppReview';
import { releaseLaunchScreen } from '../lib/launchScreen';
import {
  saveLastBendRoute,
  type BendWorkbenchRoute,
} from '../lib/lastBendStore';
import type { CalcStackParamList } from '../navigation/calcStack';
import { firstRunPaywallOpener, openPassPaywall } from '../navigation/openPaywall';
import { PRODUCT_NAME } from '../seo/brand';
import { useTheme } from '../theme';
import BenderQuickSheet from './benderQuickSheet';
import { formatCompactBenderLabel } from './benderQuickSheetHelpers';
import BendTabOrderSheet, { BEND_TAB_META } from './bendTabOrderSheet';
import {
  ChevronDownIcon,
  CloseIcon,
  ReorderIcon,
  WrenchIcon,
} from './toolIcons';

interface BendWorkbenchHeaderProps {
  activeRoute: BendWorkbenchRoute;
}

// 从历史等入口打开另一个弯形会新建一块屏幕；标签条从上次的位置接着滑，不先归零再跳过去。
let lastStripX: number | null = null;

/**
 * 统一弯管工作台顶栏 + 动态可排序弯形横向快切条：
 * - 行 1 (42pt): 左侧精修应用图标 + Conduit Bend Calc，右侧单行全局弯管器胶囊；
 * - 行 2 (38pt): 按用户自定义顺序渲染 6 大弯形（末尾带 ⇅ 排序按钮，长按任意胶囊也可调序）；
 * - 可选轻提示条 (~36pt): 仅当后排弯形高频使用满足阈值时出现，一键前移，绝不静默跳动破坏肌肉记忆。
 */
export default function BendWorkbenchHeader({ activeRoute }: BendWorkbenchHeaderProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NavigationProp<CalcStackParamList>>();
  const { spec } = useBenderSpec();
  const { state: tabOrderState, suggestion: latestSuggestion } = useBendTabOrder();
  // 引导条会把下面的内容整体推下去，所以只在进入或切换弯形时更新，不在算到一半时冒出来。
  const nudgeSlotRef = useRef({ route: activeRoute, suggestion: latestSuggestion });
  if (nudgeSlotRef.current.route !== activeRoute) {
    nudgeSlotRef.current = { route: activeRoute, suggestion: latestSuggestion };
  }
  const suggestion =
    latestSuggestion && nudgeSlotRef.current.suggestion?.route === latestSuggestion.route
      ? latestSuggestion
      : null;

  const [sheetOpen, setSheetOpen] = useState(false);
  const [orderSheetOpen, setOrderSheetOpen] = useState(false);
  const [orderSheetSource, setOrderSheetSource] = useState<
    'strip_button' | 'strip_long_press' | 'strip_banner'
  >('strip_button');

  // 从列表去了付费页又没买就返回：重新打开列表。
  useFocusEffect(
    useCallback(() => {
      if (consumeBenderListReopen('workbench')) setSheetOpen(true);
    }, []),
  );

  const stripScrollRef = useRef<ScrollView>(null);
  const pillLayoutsRef = useRef<Partial<Record<BendWorkbenchRoute, { x: number; width: number }>>>({});
  const stripWidthRef = useRef(0);
  const [initialStripX] = useState(() => (Platform.OS === 'web' ? null : lastStripX));
  const stripPositionedRef = useRef(initialStripX !== null);
  const stripTargetRef = useRef(initialStripX ?? 0);
  const iconLoadedRef = useRef(false);
  const lastLoggedSuggestionRef = useRef<string | null>(null);

  // 冷启动：标签条就位、图标画好之后才收起启动图。
  const releaseLaunchWhenSettled = () => {
    if (stripPositionedRef.current && iconLoadedRef.current) releaseLaunchScreen();
  };

  const scrollActiveIntoView = (route: BendWorkbenchRoute) => {
    const item = pillLayoutsRef.current[route];
    const containerW = stripWidthRef.current;
    if (!item || containerW <= 0) return;
    const targetX = Math.max(0, item.x - (containerW - item.width) / 2);
    // 选中后字体加粗会让宽度差一两个点并再次触发 onLayout，不值得重启一次滚动。
    if (stripPositionedRef.current && Math.abs(targetX - stripTargetRef.current) < 6) return;
    stripTargetRef.current = targetX;
    lastStripX = targetX;
    // 首次定位直接到位；之后切换弯形时平滑滚过去，标签条不会突然跳位。
    stripScrollRef.current?.scrollTo({ x: targetX, animated: stripPositionedRef.current });
    stripPositionedRef.current = true;
    releaseLaunchWhenSettled();
  };

  // 用 layout effect：和新内容一起开始滚动，不等新页面的埋点、存储等副作用跑完。
  useLayoutEffect(() => {
    scrollActiveIntoView(activeRoute);
  }, [activeRoute, tabOrderState.order]);

  // 智能排序引导条首次展示时记一次曝光（会话内防重复）
  useEffect(() => {
    if (!suggestion) return;
    const key = `${suggestion.route}:${suggestion.usageCount}`;
    if (lastLoggedSuggestionRef.current === key) return;
    lastLoggedSuggestionRef.current = key;
    trackGrowthEvent('bend_tab_order_changed', {
      action: 'prompt_shown',
      source: 'strip_banner',
      tool_name: bendRouteToToolName(suggestion.route),
    });
  }, [suggestion]);

  const compactLabel = formatCompactBenderLabel(spec);

  const handleSelectBend = (route: BendWorkbenchRoute, positionIndex: number) => {
    if (route === activeRoute) return;
    saveLastBendRoute(route);
    trackGrowthEvent('bend_tab_switched', {
      from: bendRouteToToolName(activeRoute),
      to: bendRouteToToolName(route),
      source: 'top_strip',
      action: `pos_${positionIndex}`,
    });
    // 切换弯形属天然空闲节点：完成 >= 3 次有效计算后安全检测应用内好评
    const firstRun = firstRunPaywallOpener(navigation);
    scheduleWorkbenchReviewCheck('workbench_switch', 450, {
      ...firstRun,
      // 排序引导条正显示时不再叠付费页。
      canOpen: () => !evaluateReorderSuggestion(getCachedBendTabOrderState()) && firstRun.canOpen(),
    });

    const nav = navigation as unknown as {
      replace?: (name: BendWorkbenchRoute) => void;
      navigate: (name: BendWorkbenchRoute) => void;
    };
    if (Platform.OS !== 'web' && typeof nav.replace === 'function') {
      nav.replace(route);
    } else {
      nav.navigate(route);
    }
  };

  const openOrderSheet = (source: 'strip_button' | 'strip_long_press' | 'strip_banner') => {
    setOrderSheetSource(source);
    setOrderSheetOpen(true);
  };

  const handleAcceptSuggestion = () => {
    if (!suggestion) return;
    pinBendTabToPosition(suggestion.route, suggestion.targetIndex);
    trackGrowthEvent('bend_tab_order_changed', {
      action: 'prompt_accepted',
      source: 'strip_banner',
      tool_name: bendRouteToToolName(suggestion.route),
    });
    showAppToast(t('tabOrder.toastUpdated'));
    stripTargetRef.current = 0;
    lastStripX = 0;
    stripScrollRef.current?.scrollTo({ x: 0, animated: true });
  };

  const handleDismissSuggestion = () => {
    if (!suggestion) return;
    dismissBendTabReorderPrompt(suggestion.route);
    trackGrowthEvent('bend_tab_order_changed', {
      action: 'prompt_dismissed',
      source: 'strip_banner',
      tool_name: bendRouteToToolName(suggestion.route),
    });
  };

  const c = theme.colors;
  const suggestionLabel = suggestion ? t(BEND_TAB_META[suggestion.route].labelKey) : '';

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: c.card,
          borderBottomColor: c.border,
          paddingTop: Platform.OS === 'web' ? 6 : Math.max(insets.top, 6),
        },
      ]}
    >
      {/* 行 1：品牌名 + 全局弯管器胶囊 */}
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('paywall.backToCalculators')}
          onPress={() => navigation.navigate('CalcHome')}
          style={({ pressed }) => [styles.brandLeft, pressed ? { opacity: 0.78 } : null]}
        >
          <Image
            source={require('../../assets/icon.png')}
            accessible={false}
            accessibilityIgnoresInvertColors
            fadeDuration={0}
            onLoadEnd={() => {
              iconLoadedRef.current = true;
              releaseLaunchWhenSettled();
            }}
            resizeMode="contain"
            style={styles.icon}
          />
          <Text
            numberOfLines={1}
            style={[styles.brandTitle, { color: c.textPrimary }]}
          >
            {PRODUCT_NAME}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('calc.benderA11y', { name: compactLabel })}
          onPress={() => {
            trackGrowthEvent('bender_sheet_opened', { source: 'workbench_header' });
            setSheetOpen(true);
          }}
          style={({ pressed }) => [
            styles.benderPill,
            {
              backgroundColor: c.chipBackground,
              borderColor: c.chipBorder,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <WrenchIcon size={13} color={c.accentText} />
          <Text
            numberOfLines={1}
            style={[styles.benderPillText, { color: c.textPrimary }]}
          >
            {compactLabel}
          </Text>
          <ChevronDownIcon size={13} color={c.textSecondary} />
        </Pressable>
      </View>

      {/* 行 2：动态可排序 6 弯形横向快切条 + 末尾 ⇅ 排序入口 */}
      <ScrollView
        ref={stripScrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentOffset={initialStripX === null ? undefined : { x: initialStripX, y: 0 }}
        onLayout={(e) => {
          stripWidthRef.current = e.nativeEvent.layout.width;
          scrollActiveIntoView(activeRoute);
        }}
        contentContainerStyle={styles.stripContent}
      >
        {tabOrderState.order.map((route, idx) => {
          const meta = BEND_TAB_META[route];
          const selected = route === activeRoute;
          return (
            <Pressable
              key={route}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onLayout={(e) => {
                const { x, width } = e.nativeEvent.layout;
                pillLayoutsRef.current[route] = { x, width };
                if (route === activeRoute) {
                  scrollActiveIntoView(activeRoute);
                }
              }}
              onPress={() => handleSelectBend(route, idx)}
              onLongPress={() => openOrderSheet('strip_long_press')}
              delayLongPress={380}
              style={({ pressed }) => [
                styles.stripPill,
                selected
                  ? {
                      backgroundColor: c.controlAccent,
                      borderColor: c.controlAccent,
                    }
                  : {
                      backgroundColor: c.chipBackground,
                      borderColor: c.chipBorder,
                    },
                // 点中后立即变成选中色，不再叠加按下的变暗，否则会先暗一下再变亮。
                pressed && !selected ? { opacity: 0.85 } : null,
              ]}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: selected ? c.onControlAccent : c.textPrimary,
                  fontSize: 13,
                  fontWeight: selected ? '700' : '600',
                }}
              >
                {t(meta.labelKey)}
              </Text>
            </Pressable>
          );
        })}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('tabOrder.openButtonA11y')}
          onPress={() => openOrderSheet('strip_button')}
          hitSlop={6}
          style={({ pressed }) => [
            styles.sortBtn,
            {
              backgroundColor: c.surfaceElevated,
              borderColor: c.chipBorder,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <ReorderIcon size={14} color={c.textSecondary} />
        </Pressable>
      </ScrollView>

      {/* 可选单行轻量引导条：高频后排弯形智能推荐置前 */}
      {suggestion ? (
        <View
          style={[
            styles.nudgeBar,
            {
              backgroundColor:
                theme.scheme === 'dark' ? c.surfaceElevated : '#EEF4FA',
              borderTopColor: c.border,
            },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[styles.nudgeText, { color: c.textPrimary }]}
          >
            {t('tabOrder.nudgeText', { name: suggestionLabel })}
          </Text>
          <View style={styles.nudgeActions}>
            <Pressable
              accessibilityRole="button"
              onPress={handleAcceptSuggestion}
              style={({ pressed }) => [
                styles.nudgeActionBtn,
                {
                  backgroundColor:
                    theme.scheme === 'dark' ? c.controlAccent : c.primary,
                  opacity: pressed ? 0.82 : 1,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={{
                  color:
                    theme.scheme === 'dark' ? c.onControlAccent : c.accent,
                  fontSize: 11.5,
                  fontWeight: '700',
                }}
              >
                {t('tabOrder.nudgeAction')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('tabOrder.nudgeDismissA11y')}
              onPress={handleDismissSuggestion}
              hitSlop={8}
              style={styles.nudgeDismissBtn}
            >
              <CloseIcon size={14} color={c.textSecondary} />
            </Pressable>
          </View>
        </View>
      ) : null}

      <BenderQuickSheet
        visible={sheetOpen}
        source="workbench_sheet"
        onClose={() => setSheetOpen(false)}
        onOpenDialIn={() =>
          navigation.navigate('GuidedCalibration', { entrySource: 'workbench_sheet' })
        }
        onOpenCustom={() =>
          navigation.navigate('Bender', { createCustom: true })
        }
        onUnlockCustom={(entryPoint) =>
          navigation.navigate('Paywall', benderListPaywallParams(entryPoint, 'workbench'))
        }
        onUnlockSaved={() => openPassPaywall(navigation, 'pass_expired')}
      />

      <BendTabOrderSheet
        visible={orderSheetOpen}
        source={orderSheetSource}
        onClose={() => setOrderSheetOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderBottomWidth: 1,
    paddingBottom: 6,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    minHeight: 42,
    gap: 8,
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 1,
    minWidth: 0,
  },
  icon: {
    width: 24,
    height: 24,
    borderRadius: 6,
  },
  brandTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  benderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 9,
    minHeight: 32,
    maxWidth: 185,
    flexShrink: 0,
  },
  benderPillText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  stripContent: {
    paddingHorizontal: 12,
    paddingTop: 5,
    gap: 6,
    alignItems: 'center',
  },
  stripPill: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortBtn: {
    width: 32,
    height: 32,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nudgeBar: {
    marginTop: 6,
    marginBottom: -6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  nudgeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  nudgeActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  nudgeActionBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  nudgeDismissBtn: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
