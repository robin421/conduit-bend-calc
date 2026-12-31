import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReduceMotion } from '../lib/useReduceMotion';
import { useTheme } from '../theme';
import {
  BendRulerIcon,
  HistoryIcon,
  ReferenceIcon,
  SettingsIcon,
  type IconProps,
} from './toolIcons';

// Stop the indicator transition on a rapid retap.
const tabTransition = {
  duration: 150,
  easing: Easing.out(Easing.cubic),
  useNativeDriver: true,
  isInteraction: false,
};

const TAB_ICONS: Record<string, ComponentType<IconProps>> = {
  CalcHome: BendRulerIcon,
  Lookup: ReferenceIcon,
  History: HistoryIcon,
  Settings: SettingsIcon,
};

interface TabItemProps {
  routeName: string;
  label: string;
  focused: boolean;
  accessibilityLabel?: string;
  onPress: () => void;
  onLongPress: () => void;
}

function TabItem({
  routeName,
  label,
  focused,
  accessibilityLabel,
  onPress,
  onLongPress,
}: TabItemProps) {
  const theme = useTheme();
  const isDark = theme.scheme === 'dark';
  const activeColor = isDark ? theme.colors.accent : theme.colors.primary;
  const inactiveColor = theme.colors.textSecondary;
  const capsuleBg = isDark
    ? 'rgba(244, 195, 23, 0.15)'
    : 'rgba(15, 43, 70, 0.09)';

  const IconComponent = TAB_ICONS[routeName] ?? BendRulerIcon;

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={focused ? { selected: true } : {}}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.tabPress, pressed && { opacity: 0.75 }]}
    >
      <View style={styles.itemInner}>
        <View style={styles.iconSlot}>
          <View pointerEvents="none" style={[styles.activeCapsule, { backgroundColor: focused ? capsuleBg : 'transparent' }]} />
          <IconComponent
            size={20}
            color={focused ? activeColor : inactiveColor}
            active={focused}
          />
        </View>
        <Text
          numberOfLines={1}
          style={[
            styles.label,
            {
              color: focused ? activeColor : inactiveColor,
              fontFamily: theme.fonts.sans,
              fontWeight: focused ? '700' : '500',
            },
          ]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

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
  const reduceMotion = useReduceMotion();
  const [railX] = useState(() => new Animated.Value(0));
  const hasPositionedRef = useRef(false);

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
    Animated.timing(railX, { ...tabTransition, toValue: targetX }).start();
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
            <TabItem
              key={route.key}
              routeName={route.name}
              label={label}
              focused={isFocused}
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
