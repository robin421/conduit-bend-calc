import type { ReactNode } from 'react';
import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';

export interface IconProps {
  size?: number;
  color?: string;
  /** 选中/活跃态：适当加粗线宽并带柔和内填充，提升底栏主次层次。 */
  active?: boolean;
}

const DEFAULT_SIZE = 20;
const DEFAULT_COLOR = '#0F2B46';

function WireframeSvg({
  size = DEFAULT_SIZE,
  children,
}: {
  size?: number;
  children: ReactNode;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {children}
    </Svg>
  );
}

const STROKE_PROPS = {
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  fill: 'none',
};

/* ------------------------------------------------------------------ */
/* Tab 图标                                                            */
/* ------------------------------------------------------------------ */

/** 计算器 / 卡尺图标 */
export function CalculateIcon({ size = 22, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Rect x="4.5" y="2.5" width="15" height="19" rx="2" stroke={color} {...STROKE_PROPS} />
      <Rect x="7.5" y="5.5" width="9" height="4" rx="0.75" stroke={color} {...STROKE_PROPS} />
      <Line x1="8" y1="13" x2="8.01" y2="13" stroke={color} {...STROKE_PROPS} />
      <Line x1="12" y1="13" x2="12.01" y2="13" stroke={color} {...STROKE_PROPS} />
      <Line x1="16" y1="13" x2="16.01" y2="13" stroke={color} {...STROKE_PROPS} />
      <Line x1="8" y1="16.5" x2="8.01" y2="16.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="12" y1="16.5" x2="12.01" y2="16.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="16" y1="16.5" x2="16.01" y2="16.5" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 速查表 / 表格尺规图标 */
export function ReferenceIcon({ size = 22, color = DEFAULT_COLOR, active = false }: IconProps) {
  const sw = active ? 2.15 : STROKE_PROPS.strokeWidth;
  return (
    <WireframeSvg size={size}>
      <Rect
        x="3"
        y="4"
        width="18"
        height="16"
        rx="2"
        stroke={color}
        {...STROKE_PROPS}
        strokeWidth={sw}
        fill={active ? color : 'none'}
        fillOpacity={active ? 0.14 : 0}
      />
      <Line x1="3" y1="9.5" x2="21" y2="9.5" stroke={color} {...STROKE_PROPS} strokeWidth={sw} />
      <Line x1="9.5" y1="9.5" x2="9.5" y2="20" stroke={color} {...STROKE_PROPS} strokeWidth={sw} />
      <Line x1="3" y1="14.75" x2="21" y2="14.75" stroke={color} {...STROKE_PROPS} strokeWidth={sw} />
    </WireframeSvg>
  );
}

/** 历史 / 时钟回溯图标 */
export function HistoryIcon({ size = 22, color = DEFAULT_COLOR, active = false }: IconProps) {
  const sw = active ? 2.15 : STROKE_PROPS.strokeWidth;
  return (
    <WireframeSvg size={size}>
      {active ? <Circle cx="12" cy="12" r="8.5" fill={color} fillOpacity={0.12} /> : null}
      <Path d="M3.5 12a8.5 8.5 0 1 0 2.5-6.01L3.5 8.5" stroke={color} {...STROKE_PROPS} strokeWidth={sw} />
      <Polyline points="3.5 4 3.5 8.5 8 8.5" stroke={color} {...STROKE_PROPS} strokeWidth={sw} />
      <Polyline points="12 7.5 12 12 15 13.75" stroke={color} {...STROKE_PROPS} strokeWidth={sw} />
    </WireframeSvg>
  );
}

/* ------------------------------------------------------------------ */
/* 计算器卡片图标                                                      */
/* ------------------------------------------------------------------ */

/** Offset（折线偏移管） */
export function OffsetIcon({ size = DEFAULT_SIZE, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Polyline points="2.5 16 8 16 16 8 21.5 8" stroke={color} {...STROKE_PROPS} />
      <Line x1="8" y1="16" x2="8" y2="19.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="16" y1="4.5" x2="16" y2="8" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 90° Stub（90° 弯管） */
export function StubIcon({ size = DEFAULT_SIZE, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Path d="M6 4v9a5 5 0 0 0 5 5h9" stroke={color} {...STROKE_PROPS} />
      <Line x1="4" y1="18" x2="8" y2="18" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 3-Point Saddle（3 点马鞍） */
export function ThreePointSaddleIcon({ size = DEFAULT_SIZE, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Polyline points="2 16 6.5 16 12 7.5 17.5 16 22 16" stroke={color} {...STROKE_PROPS} />
      <Circle cx="12" cy="15.5" r="2" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 4-Point Saddle（4 点马鞍） */
export function FourPointSaddleIcon({ size = DEFAULT_SIZE, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Polyline points="2 16.5 5 16.5 8.5 8.5 15.5 8.5 19 16.5 22 16.5" stroke={color} {...STROKE_PROPS} />
      <Rect x="10" y="13" width="4" height="3.5" rx="0.5" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** Rolling Offset（三维斜偏移） */
export function RollingOffsetIcon({ size = DEFAULT_SIZE, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Rect x="6" y="6" width="12" height="12" rx="1" stroke={color} strokeOpacity={0.35} {...STROKE_PROPS} />
      <Line x1="4" y1="18" x2="20" y2="6" stroke={color} {...STROKE_PROPS} />
      <Polyline points="15 6 20 6 20 11" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** Kicked 90°（带踢角 90°） */
export function Kicked90Icon({ size = DEFAULT_SIZE, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Path d="M4.5 17.5h6l3.5-2.5a3 3 0 0 0 1.25-2.44V4.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="15.25" y1="17.5" x2="19.5" y2="17.5" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** Conduit Fill（圆管截面穿线） */
export function ConduitFillIcon({ size = DEFAULT_SIZE, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Circle cx="12" cy="12" r="8.5" stroke={color} {...STROKE_PROPS} />
      <Circle cx="12" cy="8.5" r="2.2" stroke={color} {...STROKE_PROPS} />
      <Circle cx="9" cy="14" r="2.2" stroke={color} {...STROKE_PROPS} />
      <Circle cx="15" cy="14" r="2.2" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** Wire Size（线规截面） */
export function WireSizeIcon({ size = DEFAULT_SIZE, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Circle cx="12" cy="12" r="8" stroke={color} {...STROKE_PROPS} />
      <Circle cx="12" cy="12" r="4" stroke={color} {...STROKE_PROPS} />
      <Line x1="4" y1="20" x2="4" y2="4" stroke={color} {...STROKE_PROPS} />
      <Line x1="20" y1="20" x2="20" y2="4" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** Voltage Drop（精准折线闪电，非 Emoji） */
export function VoltageDropIcon({ size = DEFAULT_SIZE, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Polyline points="13.5 3 6.5 13 12 13 10.5 21 17.5 11 12 11 13.5 3" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** Dial In My Bender（弯管器校准准星） */
export function BenderDialIcon({ size = DEFAULT_SIZE, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Circle cx="12" cy="12" r="7.5" stroke={color} {...STROKE_PROPS} />
      <Circle cx="12" cy="12" r="2" stroke={color} {...STROKE_PROPS} />
      <Line x1="12" y1="2.5" x2="12" y2="6.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="12" y1="17.5" x2="12" y2="21.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="2.5" y1="12" x2="6.5" y2="12" stroke={color} {...STROKE_PROPS} />
      <Line x1="17.5" y1="12" x2="21.5" y2="12" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/* ------------------------------------------------------------------ */
/* 通用图标                                                            */
/* ------------------------------------------------------------------ */

/** 细线右箭头 */
export function ChevronRightIcon({ size = 18, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Polyline points="9 6 15 12 9 18" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 双页复制图标 */
export function CopyIcon({ size = 18, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Rect x="9" y="9" width="11" height="11" rx="2" stroke={color} {...STROKE_PROPS} />
      <Path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 汉堡菜单图标 */
export function MenuIcon({ size = 20, color = '#FFFFFF' }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Line x1="4" y1="7" x2="20" y2="7" stroke={color} {...STROKE_PROPS} />
      <Line x1="4" y1="12" x2="20" y2="12" stroke={color} {...STROKE_PROPS} />
      <Line x1="4" y1="17" x2="20" y2="17" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 弯管工作台底栏图标（标尺） */
export function BendRulerIcon({ size = 22, color = DEFAULT_COLOR, active = false }: IconProps) {
  const sw = active ? 2.15 : STROKE_PROPS.strokeWidth;
  return (
    <WireframeSvg size={size}>
      <Rect
        x="3"
        y="6.5"
        width="18"
        height="11"
        rx="2"
        stroke={color}
        {...STROKE_PROPS}
        strokeWidth={sw}
        fill={active ? color : 'none'}
        fillOpacity={active ? 0.15 : 0}
      />
      <Line x1="7.5" y1="6.5" x2="7.5" y2="11" stroke={color} {...STROKE_PROPS} strokeWidth={sw} />
      <Line x1="12" y1="6.5" x2="12" y2="12.5" stroke={color} {...STROKE_PROPS} strokeWidth={sw} />
      <Line x1="16.5" y1="6.5" x2="16.5" y2="11" stroke={color} {...STROKE_PROPS} strokeWidth={sw} />
    </WireframeSvg>
  );
}

/** 设置齿轮图标 */
export function SettingsIcon({ size = 22, color = DEFAULT_COLOR, active = false }: IconProps) {
  const sw = active ? 2.1 : STROKE_PROPS.strokeWidth;
  return (
    <WireframeSvg size={size}>
      <Circle
        cx="12"
        cy="12"
        r="3"
        stroke={color}
        {...STROKE_PROPS}
        strokeWidth={sw}
        fill={active ? color : 'none'}
        fillOpacity={active ? 0.22 : 0}
      />
      <Path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
        stroke={color}
        {...STROKE_PROPS}
        strokeWidth={sw}
      />
    </WireframeSvg>
  );
}

/** 扳手图标（用于顶栏弯管器胶囊） */
export function WrenchIcon({ size = 16, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Path
        d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.1-3.1a5 5 0 0 1-6.9 6.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a5 5 0 0 1 6.9-6.9l-3.1 3.1Z"
        stroke={color}
        {...STROKE_PROPS}
      />
    </WireframeSvg>
  );
}

/** 下拉细线箭头 */
export function ChevronDownIcon({ size = 16, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Polyline points="6 9 12 15 18 9" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 勾选图标 */
export function CheckIcon({ size = 18, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Polyline points="5 12.5 10 17.5 19.5 7.5" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 关闭 X 图标 */
export function CloseIcon({ size = 18, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Line x1="6" y1="6" x2="18" y2="18" stroke={color} {...STROKE_PROPS} />
      <Line x1="18" y1="6" x2="6" y2="18" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 放大全屏预览图标 */
export function ExpandIcon({ size = 16, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Polyline points="15 4 20 4 20 9" stroke={color} {...STROKE_PROPS} />
      <Polyline points="9 20 4 20 4 15" stroke={color} {...STROKE_PROPS} />
      <Line x1="20" y1="4" x2="14" y2="10" stroke={color} {...STROKE_PROPS} />
      <Line x1="4" y1="20" x2="10" y2="14" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 退格删除图标 */
export function BackspaceIcon({ size = 20, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z" stroke={color} {...STROKE_PROPS} />
      <Line x1="12.5" y1="9.5" x2="17.5" y2="14.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="17.5" y1="9.5" x2="12.5" y2="14.5" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 排序双向图标（顶部 Tab 末尾排序入口） */
export function ReorderIcon({ size = 16, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Polyline points="4 8 7 5 10 8" stroke={color} {...STROKE_PROPS} />
      <Line x1="7" y1="5" x2="7" y2="19" stroke={color} {...STROKE_PROPS} />
      <Polyline points="14 16 17 19 20 16" stroke={color} {...STROKE_PROPS} />
      <Line x1="17" y1="5" x2="17" y2="19" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 上移箭头 */
export function ArrowUpIcon({ size = 16, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Polyline points="6 14 12 8 18 14" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 下移箭头 */
export function ArrowDownIcon({ size = 16, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Polyline points="6 10 12 16 18 10" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 置顶图标 */
export function PinTopIcon({ size = 16, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Line x1="5" y1="5" x2="19" y2="5" stroke={color} {...STROKE_PROPS} />
      <Polyline points="7 14 12 9 17 14" stroke={color} {...STROKE_PROPS} />
      <Line x1="12" y1="9" x2="12" y2="19" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 警告三角图标（替换 emoji） */
export function AlertTriangleIcon({ size = 18, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Path
        d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
        stroke={color}
        {...STROKE_PROPS}
      />
      <Line x1="12" y1="9" x2="12" y2="13" stroke={color} {...STROKE_PROPS} />
      <Line x1="12" y1="17" x2="12.01" y2="17" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 错误圆圈感叹号图标（替换 emoji） */
export function ErrorCircleIcon({ size = 18, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Circle cx="12" cy="12" r="9.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="12" y1="8" x2="12" y2="12.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="12" y1="16" x2="12.01" y2="16" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 信息圆圈图标（替换 emoji） */
export function InfoCircleIcon({ size = 18, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Circle cx="12" cy="12" r="9.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="12" y1="16" x2="12" y2="11.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="12" y1="8" x2="12.01" y2="8" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 搜索放大镜图标 */
export function SearchIcon({ size = 16, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Circle cx="11" cy="11" r="7" stroke={color} {...STROKE_PROPS} />
      <Line x1="20" y1="20" x2="16.1" y2="16.1" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 盾牌校验图标（Paywall 卡管检查权益） */
export function ShieldCheckIcon({ size = 18, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Path
        d="M12 3 5 6v6c0 4.6 3 7.9 7 9 4-1.1 7-4.4 7-9V6l-7-3Z"
        stroke={color}
        {...STROKE_PROPS}
      />
      <Polyline points="9 12 11.2 14.2 15.2 9.8" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 列表导出图标（Paywall 历史导出权益） */
export function ListExportIcon({ size = 18, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Rect x="4" y="3.5" width="16" height="17" rx="2" stroke={color} {...STROKE_PROPS} />
      <Line x1="8" y1="8.5" x2="16" y2="8.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="8" y1="12.5" x2="16" y2="12.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="8" y1="16.5" x2="13" y2="16.5" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 禁止/无广告图标（Lucide Ban 线性风格） */
export function BanIcon({ size = 14, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Circle cx="12" cy="12" r="9.5" stroke={color} {...STROKE_PROPS} />
      <Line x1="5.3" y1="5.3" x2="18.7" y2="18.7" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 离线可用图标（Lucide WifiOff 线性风格） */
export function WifiOffIcon({ size = 14, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Line x1="2" y1="2" x2="22" y2="22" stroke={color} {...STROKE_PROPS} />
      <Path d="M8.5 16.5a5 5 0 0 1 7 0" stroke={color} {...STROKE_PROPS} />
      <Path d="M2 8.82a15 15 0 0 1 4.17-2.65" stroke={color} {...STROKE_PROPS} />
      <Path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76" stroke={color} {...STROKE_PROPS} />
      <Path d="M16.85 11.25a10 10 0 0 1 2.22 1.68" stroke={color} {...STROKE_PROPS} />
      <Path d="M5 12.86a10 10 0 0 1 5.17-2.69" stroke={color} {...STROKE_PROPS} />
      <Line x1="12" y1="20" x2="12.01" y2="20" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}

/** 后续更新图标（Lucide RefreshCw 线性风格） */
export function RefreshCwIcon({ size = 14, color = DEFAULT_COLOR }: IconProps) {
  return (
    <WireframeSvg size={size}>
      <Path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" stroke={color} {...STROKE_PROPS} />
      <Path d="M3 3v5h5" stroke={color} {...STROKE_PROPS} />
      <Path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" stroke={color} {...STROKE_PROPS} />
      <Path d="M16 16h5v5" stroke={color} {...STROKE_PROPS} />
    </WireframeSvg>
  );
}
