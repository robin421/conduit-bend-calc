import {
  DarkTheme as NavigationDarkTheme,
  DefaultTheme as NavigationDefaultTheme,
  Theme as NavigationTheme,
} from '@react-navigation/native';
import { Platform, useColorScheme } from 'react-native';
import { interactionColors } from './interactionColors';
import { brandPalette } from './brandPalette';

export type ColorSchemeName = 'light' | 'dark';

export interface ThemeColors {
  controlAccent: string;
  onControlAccent: string;
  pressFeedback: string;
  /** 文本选中底色，半透明黄以保留深浅模式的文字可读性。 */
  selection: string;
  /** 主色：图标深蓝，顶栏 / 结果卡 / 主按钮 */
  primary: string;
  /** 主色用于文字/图标时的可读变体（深色模式自动转浅色） */
  primaryText: string;
  /** 强调色：图标黄色，选中态 / CTA / 关键数字单位 */
  accent: string;
  /** 强调色用于浅底小字号文字时的深金变体，保证 WCAG AA 对比度 */
  accentText: string;
  /** 页面背景 */
  background: string;
  /** 卡片底 */
  card: string;
  /** 正文主色 */
  textPrimary: string;
  /** 次要文字 */
  textSecondary: string;
  /** 深色底上的文字 / 主按钮文字 */
  onPrimary: string;
  /** 成功态 */
  success: string;
  /** 错误态 */
  error: string;
  /** 分隔线 / 输入框描边 */
  border: string;
  /** 结果卡背景 */
  resultBackground: string;
  /** 结果卡文字 */
  resultText: string;
  /** 结果卡标签文字 */
  resultLabel: string;
  /** 黄底上的深蓝文字 */
  onAccent: string;
  /** v2.0 工地工作台 & 双视图 CAD 工程图纸专用语义色（方案 A 亮色 + 方案 C 暗色） */
  surfaceElevated: string;
  chipBackground: string;
  chipBorder: string;
  diagramCanvas: string;
  diagramGrid: string;
  diagramConduitStroke: string;
  diagramConduitFill: string;
  diagramArcPrimary: string;
  diagramArcSecondary: string;
  diagramObstacleFill: string;
  diagramObstacleStroke: string;
  diagramBadgeBg: string;
  diagramBadgeBorder: string;
  diagramBadgeText: string;
  diagramDimLine: string;
  diagramMark: string;
  feasibleBg: string;
  feasibleBorder: string;
  feasibleText: string;
  tightBg: string;
  tightBorder: string;
  tightText: string;
  impossibleBg: string;
  impossibleBorder: string;
  impossibleText: string;
}

export const lightColors: ThemeColors = {
  ...interactionColors,
  selection: `${brandPalette.yellow}59`,
  primary: brandPalette.navy,
  primaryText: brandPalette.navy,
  accent: brandPalette.yellow,
  accentText: brandPalette.goldText,
  background: '#F4F7FA',
  card: '#FFFFFF',
  textPrimary: '#0E1C2F',
  textSecondary: '#52677B',
  onPrimary: '#FFFFFF',
  success: '#16A34A',
  error: '#DC2626',
  border: '#D5DFE9',
  resultBackground: '#0E2038',
  resultText: '#FFFFFF',
  resultLabel: '#B9CCE0',
  onAccent: brandPalette.navy,
  surfaceElevated: '#EEF3F8',
  chipBackground: '#F7FAFC',
  chipBorder: '#CBD6E2',
  diagramCanvas: '#FFFFFF',
  diagramGrid: '#E6EEF5',
  diagramConduitStroke: '#1E2D3D',
  diagramConduitFill: '#CBD5E1',
  diagramArcPrimary: '#16A34A',
  diagramArcSecondary: '#D97706',
  diagramObstacleFill: '#E5EDF5',
  diagramObstacleStroke: '#64748B',
  diagramBadgeBg: '#FFFFFF',
  diagramBadgeBorder: '#CBD5E1',
  diagramBadgeText: '#0E1C2F',
  diagramDimLine: '#475569',
  diagramMark: '#DC2626',
  feasibleBg: '#0F3B24',
  feasibleBorder: '#22C55E',
  feasibleText: '#4ADE80',
  tightBg: '#422B06',
  tightBorder: '#F59E0B',
  tightText: '#FCD34D',
  impossibleBg: '#451218',
  impossibleBorder: '#EF4444',
  impossibleText: '#FCA5A5',
};

export const darkColors: ThemeColors = {
  ...interactionColors,
  selection: `${brandPalette.yellow}40`,
  primary: '#111923',
  primaryText: '#F1F5F9',
  accent: brandPalette.yellow,
  accentText: brandPalette.yellow,
  background: '#0F151D',
  card: '#18212C',
  textPrimary: '#F4F7FA',
  textSecondary: '#9AA8B8',
  onPrimary: '#FFFFFF',
  success: '#4ADE80',
  error: '#F87171',
  border: '#233041',
  resultBackground: '#131D2A',
  resultText: '#FFFFFF',
  resultLabel: '#9CB2C9',
  onAccent: brandPalette.navy,
  surfaceElevated: '#131B26',
  chipBackground: '#0F151D',
  chipBorder: '#233041',
  diagramCanvas: '#131B25',
  diagramGrid: '#1F2C3B',
  diagramConduitStroke: '#E2E8F0',
  diagramConduitFill: '#475569',
  diagramArcPrimary: '#4ADE80',
  diagramArcSecondary: '#F4C317',
  diagramObstacleFill: '#1E2D3E',
  diagramObstacleStroke: '#64748B',
  diagramBadgeBg: '#16202C',
  diagramBadgeBorder: '#37485E',
  diagramBadgeText: '#F1F5F9',
  diagramDimLine: '#94A8BE',
  diagramMark: '#F87171',
  feasibleBg: '#0F3320',
  feasibleBorder: '#22C55E',
  feasibleText: '#4ADE80',
  tightBg: '#3D2705',
  tightBorder: '#F59E0B',
  tightText: '#FCD34D',
  impossibleBg: '#3F1216',
  impossibleBorder: '#F87171',
  impossibleText: '#FCA5A5',
};

/** 圆角 8pt（保留向后兼容） */
export const radius = 8;

/** 语义圆角阶梯：全 App 与二级页共用，替代硬编码数字 */
export const radii = {
  badge: 4,
  chip: 7,
  control: 8,
  card: 10,
  modal: 14,
  sheet: 18,
  pill: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const fontSize = {
  /** 结果数字 40pt */
  result: 40,
  /** 标题 24pt */
  title: 24,
  /** 正文 16pt */
  body: 16,
  /** 次要 14pt */
  secondary: 14,
} as const;

export const fonts = {
  sans:
    Platform.OS === 'web'
      ? '"IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
      : 'IBM Plex Sans',
  mono:
    Platform.OS === 'web'
      ? '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
      : 'JetBrains Mono',
} as const;

export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
} as const;

export const size = {
  /** 按钮最小高度 56pt */
  buttonMinHeight: 56,
  /** 数字 / 选择按钮 ≥64pt */
  selectionButtonHeight: 64,
  /** 首页大卡片最小高度 72pt */
  largeCardMinHeight: 72,
} as const;

export interface Theme {
  scheme: ColorSchemeName;
  colors: ThemeColors;
  radius: number;
  radii: typeof radii;
  spacing: typeof spacing;
  fontSize: typeof fontSize;
  fontWeight: typeof fontWeight;
  fonts: typeof fonts;
  size: typeof size;
}

export const lightTheme: Theme = {
  scheme: 'light',
  colors: lightColors,
  radius,
  radii,
  spacing,
  fontSize,
  fontWeight,
  fonts,
  size,
};

export const darkTheme: Theme = {
  scheme: 'dark',
  colors: darkColors,
  radius,
  radii,
  spacing,
  fontSize,
  fontWeight,
  fonts,
  size,
};

export function getTheme(scheme: ColorSchemeName | null | undefined): Theme {
  return scheme === 'dark' ? darkTheme : lightTheme;
}

export function useTheme(): Theme {
  return getTheme(useColorScheme());
}

/** 将应用主题映射为 React Navigation 主题，保证导航容器/页面底色跟随深色模式 */
export function getNavigationTheme(theme: Theme): NavigationTheme {
  const base = theme.scheme === 'dark' ? NavigationDarkTheme : NavigationDefaultTheme;
  return {
    ...base,
    dark: theme.scheme === 'dark',
    colors: {
      ...base.colors,
      primary: theme.colors.primary,
      background: theme.colors.background,
      card: theme.colors.card,
      text: theme.colors.textPrimary,
      border: theme.colors.border,
      notification: theme.colors.accent,
    },
  };
}
