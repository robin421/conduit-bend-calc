import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useReduceMotion } from '../lib/useReduceMotion';

interface AnimatedModalOverlayProps {
  visible: boolean;
  onRequestClose: () => void;
  backdropColor?: string;
  backdropAccessibilityLabel?: string;
  statusBarTranslucent?: boolean;
  navigationBarTranslucent?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}

/**
 * 通用中心弹窗动画宿主：遮罩淡入 + 卡片轻缩放落位（0.96 -> 1，180ms out-cubic），
 * 离场 140ms 播完后再卸载 Modal；自动遵循 Reduce Motion 无障碍设置。
 */
export default function AnimatedModalOverlay({
  visible,
  onRequestClose,
  backdropColor = 'rgba(8, 15, 26, 0.72)',
  backdropAccessibilityLabel,
  statusBarTranslucent = true,
  navigationBarTranslucent = false,
  containerStyle,
  contentStyle,
  children,
}: AnimatedModalOverlayProps) {
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (reduceMotion) {
        progress.setValue(1);
        return;
      }
      progress.setValue(0);
      const anim = Animated.timing(progress, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      });
      anim.start();
      return () => anim.stop();
    }

    if (!mounted) return;
    if (reduceMotion) {
      progress.setValue(0);
      setMounted(false);
      return;
    }
    const anim = Animated.timing(progress, {
      toValue: 0,
      duration: 140,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished) setMounted(false);
    });
    return () => anim.stop();
  }, [mounted, progress, reduceMotion, visible]);

  if (!mounted) return null;

  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1],
  });

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={onRequestClose}
      statusBarTranslucent={statusBarTranslucent}
      navigationBarTranslucent={navigationBarTranslucent}
    >
      <View style={[styles.overlay, containerStyle]}>
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFillObject,
            { backgroundColor: backdropColor, opacity: progress },
          ]}
        />
        <Pressable
          accessibilityRole={backdropAccessibilityLabel ? 'button' : undefined}
          accessibilityLabel={backdropAccessibilityLabel}
          style={StyleSheet.absoluteFillObject}
          onPress={onRequestClose}
        />
        <Animated.View
          style={[
            styles.content,
            {
              opacity: progress,
              transform: [{ scale }],
            },
            contentStyle,
          ]}
        >
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  content: {
    width: '100%',
    alignItems: 'center',
  },
});
