import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme';
import {
  BendRulerIcon,
  HistoryIcon,
  ReferenceIcon,
  SettingsIcon,
  type IconProps,
} from './toolIcons';

const TAB_ICONS: Record<string, ComponentType<IconProps>> = {
  CalcHome: BendRulerIcon,
  Lookup: ReferenceIcon,
  History: HistoryIcon,
  Settings: SettingsIcon,
};

interface AnimatedTabItemProps {
  routeKey: string;
  routeName: string;
  label: string;
  focused: boolean;
  reduceMotion: boolean;
  accessibilityLabel?: string;
  onPress: () => void;
  onLongPress: () => void;
}

function AnimatedTabItem({
  routeName,
  label,
  focused,
  reduceMotion,
  accessibilityLabel,
  onPress,
  onLongPress,
}: AnimatedTabItemProps) {
  const theme = useTheme();
  const focusAnim = useRef(new Animated.Value(focused ? 1 : 0)).current;
  const pressAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduceMotion) {
      focusAnim.setValue(focused ? 1 : 0);
      return;
    }
    Animated.spring(focusAnim, {
      toValue: focused ? 1 : 0,
      stiffness: 290,
      damping: 22,
      mass: 0.75,
      useNativeDriver: true,
    }).start();
  }, [focusAnim, focused, reduceMotion]);

  const handlePressIn = () => {
    if (reduceMotion) return;
    Animated.timing(pressAnim, {
      toValue: 0.92,
      duration: 85,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    if (reduceMotion) return;
    Animated.spring(pressAnim, {
      toValue: 1,
      stiffness: 340,
      damping: 18,
      mass: 0.7,
      useNativeDriver: true,
    }).start();
  };

  const isDark = theme.scheme === 'dark';
  const activeColor = isDark ? theme.colors.accent : theme.colors.primary;
  const inactiveColor = theme.colors.textSecondary;
  const capsuleBg = isDark
    ? 'rgba(244, 195, 23, 0.15)'
    : 'rgba(15, 43, 70, 0.09)';

  const IconComponent = TAB_ICONS[routeName] ?? BendRulerIcon;

  const pillScaleX = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.7, 1],
  });
  const iconTranslateY = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -1.5],
  });
  const iconScale = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.07],
  });

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={focused ? { selected: true } : {}}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.tabPress}
    >
      <Animated.View
        style={[
          styles.itemInner,
          { transform: [{ scale: pressAnim }] },
        ]}
      >
        <View style={styles.iconSlot}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeCapsule,
              {
                backgroundColor: capsuleBg,
                opacity: focusAnim,
                transform: [{ scaleX: pillScaleX }],
              },
            ]}
          />
          <Animated.View
            style={{
              transform: [
                { translateY: iconTranslateY },
                { scale: iconScale },
              ],
            }}
          >
            <IconComponent
              size={20}
              color={focused ? activeColor : inactiveColor}
              active={focused}
            />
          </Animated.View>
        </View>
        <Text
          numberOfLines={1}
          style={[
            styles.label,
            {
              color: focused ? activeColor : inactiveColor,
              fontWeight: focused ? '700' : '500',
            },
          ]}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/**
 * 方案 A 精修自定义底部导航栏（零第三方依赖，纯 RN Animated GPU 60fps）：
 * - 顶部 3pt 精密弹簧滑块在 4 栏间丝滑平移；
 * - 选中项呈现克制柔光胶囊 + 图标微抬起加粗填充 + 按压弹性回弹；
 * - 保持与原底栏一致的紧凑高度（0 挤压首屏），严格遵循系统 Reduce Motion 无障碍开关。
 */
export default function AnimatedTabBar({
  state,
  descriptors,
  navigation,
  onTabSwitched,
}: BottomTabBarProps & {
  onTabSwitched?: (from: string, to: string) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [barWidth, setBarWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const railX = useRef(new Animated.Value(0)).current;
  const hasPositionedRef = useRef(false);

  // 检测系统“减少动画”无障碍偏好
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(Boolean(enabled));
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  // Android 键盘弹出会把整页压矮；底栏不收起就会先跳到屏幕中间，再被键盘顶住。
  const [keyboardShown, setKeyboardShown] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardShown(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Paywall 或桌面端通过 tabBarStyle: { display: 'none' } 隐藏底栏
  const focusedRoute = state.routes[state.index];
  const focusedOptions = descriptors[focusedRoute.key]?.options;
  const flattenedStyle = StyleSheet.flatten(focusedOptions?.tabBarStyle);
  const hidden =
    Boolean(flattenedStyle && 'display' in flattenedStyle && flattenedStyle.display === 'none') ||
    (keyboardShown && Boolean(focusedOptions?.tabBarHideOnKeyboard));

  const routeCount = Math.max(1, state.routes.length);
  const tabWidth = barWidth > 0 ? barWidth / routeCount : 0;

  useEffect(() => {
    if (tabWidth <= 0) return;
    const targetX = state.index * tabWidth;
    // 底栏收起时没有画面可动，直接就位；此时播放动画，再出现时指示条会停在旧标签上。
    if (!hasPositionedRef.current || reduceMotion || hidden) {
      hasPositionedRef.current = true;
      railX.setValue(targetX);
      return;
    }
    Animated.spring(railX, {
      toValue: targetX,
      stiffness: 260,
      damping: 24,
      mass: 0.8,
      useNativeDriver: true,
    }).start();
  }, [hidden, railX, reduceMotion, state.index, tabWidth]);

  if (hidden) return null;

  const isWeb = Platform.OS === 'web';
  const isDark = theme.scheme === 'dark';
  const bottomPad =
    Platform.OS === 'android'
      ? Math.max(insets.bottom, 6)
      : Math.max(6, insets.bottom);
  const barHeight =
    Platform.OS === 'android'
      ? 60 + bottomPad
      : isWeb
        ? 58 + bottomPad
        : 54 + bottomPad;

  const railColor = isDark ? theme.colors.accent : theme.colors.primary;

  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && w !== barWidth) {
          setBarWidth(w);
        }
      }}
      style={[
        styles.container,
        {
          height: barHeight,
          paddingBottom: bottomPad,
          backgroundColor: theme.colors.card,
          borderTopColor: theme.colors.border,
        },
      ]}
    >
      {/* 顶部 3pt 弹性滑动指示轨 */}
      {tabWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.railSlot,
            {
              width: tabWidth,
              transform: [{ translateX: railX }],
            },
          ]}
        >
          <View style={[styles.railBar, { backgroundColor: railColor }]} />
        </Animated.View>
      ) : null}

      <View style={styles.row}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const label =
            typeof options.tabBarLabel === 'string'
              ? options.tabBarLabel
              : typeof options.title === 'string'
                ? options.title
                : route.name;
          const isFocused = state.index === index;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              onTabSwitched?.(focusedRoute.name, route.name);
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <AnimatedTabItem
              key={route.key}
              routeKey={route.key}
              routeName={route.name}
              label={label}
              focused={isFocused}
              reduceMotion={reduceMotion}
              accessibilityLabel={options.tabBarAccessibilityLabel}
              onPress={onPress}
              onLongPress={onLongPress}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
    position: 'relative',
    paddingTop: 5,
  },
  railSlot: {
    position: 'absolute',
    top: 0,
    left: 0,
    height: 3,
    alignItems: 'center',
  },
  railBar: {
    width: 30,
    height: 3,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabPress: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    width: '100%',
  },
  iconSlot: {
    width: 50,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  activeCapsule: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 10,
  },
  label: {
    fontSize: 11,
    letterSpacing: 0.15,
    lineHeight: 13,
  },
});
