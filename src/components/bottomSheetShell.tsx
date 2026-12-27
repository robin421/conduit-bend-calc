import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type DimensionValue,
} from 'react-native';
import { initialWindowMetrics } from 'react-native-safe-area-context';

import { useReduceMotion } from '../lib/useReduceMotion';
import { useTheme } from '../theme';
import { CloseIcon } from './toolIcons';

// 铺满全屏的弹窗在部分 Android 机型上读取不到常规安全区，需保留初始导航栏高度。
const ANDROID_NAV_BAR =
  Platform.OS === 'android' ? (initialWindowMetrics?.insets.bottom ?? 0) : 0;

interface BottomSheetShellProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  closeLabel: string;
  onClose: () => void;
  /** 固定高度（如 '82%'，避免搜索/切换筛选项时顶边跳动） */
  fixedHeight?: DimensionValue;
  /** 最大高度（默认 '84%'） */
  maxHeight?: DimensionValue;
  children: ReactNode;
}

/**
 * 统一底部抽屉容器（手柄条 + 标题/副标题 + 矢量关闭键 + Android 导航栏安全区），
 * 供 BenderQuickSheet 与 BendTabOrderSheet 共用。
 */
export default function BottomSheetShell({
  visible,
  title,
  subtitle,
  closeLabel,
  onClose,
  fixedHeight,
  maxHeight = '84%',
  children,
}: BottomSheetShellProps) {
  const theme = useTheme();
  const c = theme.colors;
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const backdropOpacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const sheetTranslateY = useRef(new Animated.Value(visible ? 0 : 360)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (reduceMotion) {
        backdropOpacity.setValue(1);
        sheetTranslateY.setValue(0);
        return;
      }
      backdropOpacity.setValue(0);
      sheetTranslateY.setValue(360);
      const anim = Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: 0,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);
      anim.start();
      return () => anim.stop();
    }

    if (!mounted) return;
    if (reduceMotion) {
      backdropOpacity.setValue(0);
      sheetTranslateY.setValue(360);
      setMounted(false);
      return;
    }
    const anim = Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: 360,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    anim.start(({ finished }) => {
      if (finished) setMounted(false);
    });
    return () => anim.stop();
  }, [backdropOpacity, mounted, reduceMotion, sheetTranslateY, visible]);

  if (!mounted) return null;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={styles.backdropWrap}>
        <Animated.View
          pointerEvents="none"
          style={[styles.backdrop, { opacity: backdropOpacity }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          style={StyleSheet.absoluteFillObject}
          onPress={onClose}
        />
        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: c.card,
              borderColor: c.border,
              borderTopLeftRadius: theme.radii.sheet,
              borderTopRightRadius: theme.radii.sheet,
              transform: [{ translateY: sheetTranslateY }],
              ...(fixedHeight !== undefined ? { height: fixedHeight } : { maxHeight }),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: c.border }]} />
          <View style={styles.header}>
            <View style={styles.titleWrap}>
              <Text style={[styles.title, { color: c.textPrimary, fontFamily: theme.fonts.sans }]}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={[styles.subtitle, { color: c.textSecondary, fontFamily: theme.fonts.sans }]}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
              onPress={onClose}
              hitSlop={8}
              style={styles.closeBtn}
            >
              <CloseIcon size={20} color={c.textSecondary} />
            </Pressable>
          </View>
          {children}
        </Animated.View>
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
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: Platform.OS === 'ios' ? 28 : 18 + ANDROID_NAV_BAR,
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
  titleWrap: {
    flex: 1,
    minWidth: 0,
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
});
