import { ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { useTheme } from '../theme';

export type BigButtonVariant = 'primary' | 'accent' | 'secondary' | 'option';
export type BigButtonSize = 'default' | 'selection';

interface BigButtonProps {
  title: string;
  onPress?: () => void;
  variant?: BigButtonVariant;
  size?: BigButtonSize;
  selected?: boolean;
  disabled?: boolean;
  loading?: boolean;
  expanded?: boolean;
  /** 密集网格（如每行 5–6 个的线规/管径选项）：收窄左右内边距，标题强制单行并允许轻微缩字，避免 "250"、"4/0" 被折成两行 */
  dense?: boolean;
  /** 右侧可选紧凑图标（如设置页顶部 Pro CTA 右箭头） */
  rightIcon?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export default function BigButton({
  title,
  onPress,
  variant = 'primary',
  size = 'default',
  selected = false,
  disabled = false,
  loading = false,
  expanded,
  dense = false,
  rightIcon,
  style,
}: BigButtonProps) {
  const theme = useTheme();
  const isDisabled = disabled || loading;
  const resolvedVariant: BigButtonVariant = selected ? 'accent' : variant;

  const backgroundColor =
    resolvedVariant === 'primary'
      ? theme.colors.primary
      : resolvedVariant === 'accent'
        ? theme.colors.controlAccent
        : resolvedVariant === 'secondary' && theme.scheme === 'dark'
          ? theme.colors.background
          : theme.colors.card;

  const textColor =
    resolvedVariant === 'primary'
      ? theme.colors.onPrimary
      : resolvedVariant === 'accent'
        ? theme.colors.onControlAccent
        : resolvedVariant === 'option'
          ? theme.colors.textPrimary
          : theme.colors.primaryText;

  const showHairline =
    resolvedVariant === 'secondary' || resolvedVariant === 'option';

  const height =
    size === 'selection' ? theme.size.selectionButtonHeight : theme.size.buttonMinHeight;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: isDisabled, busy: loading, expanded }}
      disabled={isDisabled}
      onPress={onPress}
      android_ripple={{ color: theme.colors.pressFeedback }}
      style={[
        styles.button,
        {
          backgroundColor,
          borderRadius: theme.radius,
          minHeight: height,
          borderWidth: showHairline
            ? Platform.OS === 'android'
              ? 1
              : StyleSheet.hairlineWidth
            : 0,
          borderColor: theme.colors.border,
          opacity: loading ? 0.85 : disabled ? 0.4 : 1,
        },
        dense ? styles.dense : null,
        style,
      ]}
    >
      {({ pressed }) => (
        <>
          {pressed && !isDisabled && Platform.OS !== 'android' ? (
            <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { backgroundColor: theme.colors.pressFeedback }]} />
          ) : null}
          <View style={styles.content}>
            {loading ? <ActivityIndicator size="small" color={textColor} /> : null}
            <Text
              numberOfLines={dense ? 1 : undefined}
              adjustsFontSizeToFit={dense}
              minimumFontScale={dense ? 0.8 : undefined}
              style={{
                color: textColor,
                fontFamily: theme.fonts.sans,
                fontSize: 14.5,
                fontWeight: '700',
                fontVariant: ['tabular-nums'],
                letterSpacing: 0.15,
                includeFontPadding: false,
              }}
            >
              {title}
            </Text>
            {rightIcon ?? null}
          </View>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    overflow: 'hidden',
  },
  dense: {
    paddingHorizontal: 4,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
