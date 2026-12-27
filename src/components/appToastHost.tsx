import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { subscribeAppToast, type AppToastPayload } from '../lib/appToast';
import { useReduceMotion } from '../lib/useReduceMotion';
import { useTheme } from '../theme';

/** 全局统一底部 Toast 宿主：柔和上浮淡入 + 渐隐退场（自动遵循 Reduce Motion）。 */
export default function AppToastHost() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [toast, setToast] = useState<AppToastPayload | null>(null);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let activeAnim: Animated.CompositeAnimation | undefined;
    const unsubscribe = subscribeAppToast((next) => {
      if (timer) clearTimeout(timer);
      activeAnim?.stop();
      if (!next) {
        if (reduceMotion) {
          progress.setValue(0);
          setToast(null);
          return;
        }
        activeAnim = Animated.timing(progress, {
          toValue: 0,
          duration: 140,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        });
        activeAnim.start(({ finished }) => {
          if (finished) setToast(null);
        });
        return;
      }

      setToast(next);
      if (reduceMotion) {
        progress.setValue(1);
      } else {
        progress.setValue(0);
        activeAnim = Animated.timing(progress, {
          toValue: 1,
          duration: 160,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        });
        activeAnim.start();
      }

      timer = setTimeout(() => {
        if (reduceMotion) {
          progress.setValue(0);
          setToast((current) => (current?.id === next.id ? null : current));
          return;
        }
        activeAnim = Animated.timing(progress, {
          toValue: 0,
          duration: 140,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        });
        activeAnim.start(({ finished }) => {
          if (finished) {
            setToast((current) => (current?.id === next.id ? null : current));
          }
        });
      }, next.durationMs);
    });
    return () => {
      if (timer) clearTimeout(timer);
      activeAnim?.stop();
      unsubscribe();
    };
  }, [progress, reduceMotion]);

  if (!toast) return null;

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [12, 0],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.wrapper,
        {
          bottom: Math.max(insets.bottom, 12) + 16,
          paddingHorizontal: theme.spacing.md,
          opacity: progress,
          transform: [{ translateY }],
        },
      ]}
    >
      <View
        accessibilityRole="alert"
        style={[
          styles.pill,
          {
            backgroundColor: theme.colors.primary,
            borderColor: theme.colors.accent,
            borderRadius: theme.radius,
            paddingHorizontal: theme.spacing.md,
            paddingVertical: theme.spacing.sm,
          },
        ]}
      >
        <View style={[styles.dot, { backgroundColor: theme.colors.accent }]} />
        <Text
          numberOfLines={2}
          style={{
            color: theme.colors.onPrimary,
            fontFamily: theme.fonts.sans,
            fontSize: theme.fontSize.secondary,
            fontWeight: theme.fontWeight.semibold,
            flexShrink: 1,
          }}
        >
          {toast.message}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 9999,
  },
  pill: {
    maxWidth: 480,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
