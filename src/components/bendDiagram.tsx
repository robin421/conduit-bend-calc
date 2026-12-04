import { useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import Svg, { Line, Path, Text as SvgText } from 'react-native-svg';

import type { DiagramInput, DiagramLabels } from '../calculators/diagrams/diagrams.ts';
import {
  DIAGRAM_LABEL_GAP,
  DIAGRAM_TICK_HALF,
  DIAGRAM_VALUE_GAP,
  buildBendDiagram,
} from '../calculators/diagrams/diagrams.ts';
import { useI18n } from '../i18n';
import { useTheme } from '../theme.ts';

interface BendDiagramProps {
  /** 图解输入（引擎计算结果）；null 时渲染空占位，不 crash */
  input: DiagramInput | null;
  /** 图解高度（spec §4：160–200） */
  height?: number;
}

// 标注布局常量与纯函数保持同一来源（渲染与测试一致）
const TICK_HALF = DIAGRAM_TICK_HALF;
const LABEL_GAP = DIAGRAM_LABEL_GAP;
const VALUE_GAP = DIAGRAM_VALUE_GAP;

/**
 * 标记图解渲染组件：只渲染，不做数学。
 * 几何全部来自 buildBendDiagram 纯函数。
 * 颜色：管线用主题色（浅色 primary / 深色 textPrimary），mark 红色跟随 theme.error，
 * 尺寸/注释用次要文字色；深色模式自动跟随。
 */
export default function BendDiagram({ input, height = 140 }: BendDiagramProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const { width: windowWidth } = useWindowDimensions();
  /**
   * 图解宽度取所在容器的实测宽度，而非窗口宽度：
   * 宽屏下内容列仅 720px 居中，用窗口宽度会导致 SVG 溢出容器（v1.2.3 走查发现）。
   * 首次渲染未测得时回退到窗口宽度，避免空白。
   */
  const [containerWidth, setContainerWidth] = useState(0);
  const measuredWidth =
    containerWidth > 0 ? containerWidth : windowWidth - theme.spacing.md * 2;
  const width = Math.max(240, measuredWidth);

  const labels = useMemo<DiagramLabels>(
    () => ({
      shrink: t('diagram.shrink'),
      rise: t('diagram.rise'),
      roll: t('diagram.roll'),
      rotation: t('diagram.rotation'),
      totalGain: t('diagram.totalGain'),
    }),
    [t],
  );

  const diagram = useMemo(
    () => (input ? buildBendDiagram({ ...input, labels: input.labels ?? labels }, width, height) : null),
    [input, labels, width, height],
  );

  const lineColor =
    theme.scheme === 'dark' ? theme.colors.textPrimary : theme.colors.primary;
  const markColor = theme.colors.error;
  const dimColor = theme.colors.textSecondary;

  if (!diagram) {
    return (
      <View
        style={{ height }}
        onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
      />
    );
  }

  return (
    <View
      style={{ height }}
      onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
    >
      <Svg
        width={diagram.width}
        height={diagram.height}
        viewBox={`0 0 ${diagram.width} ${diagram.height}`}
      >
        <Path
          d={diagram.conduitPath}
          stroke={lineColor}
          strokeWidth={4.5}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {diagram.dimensions.map((dim, i) => (
          <Line
            key={`dim-${i}`}
            x1={dim.from.x}
            y1={dim.from.y}
            x2={dim.to.x}
            y2={dim.to.y}
            stroke={dimColor}
            strokeWidth={1}
          />
        ))}
        {diagram.dimensions.map((dim, i) => (
          <SvgText
            key={`dimlabel-${i}`}
            x={dim.labelAt.x}
            y={dim.labelAt.y}
            fill={dimColor}
            fontSize={12}
            textAnchor="middle"
          >
            {dim.label}
          </SvgText>
        ))}
        {diagram.marks.map((mark, i) => (
          <Line
            key={`tick-${i}`}
            x1={mark.point.x - mark.tickDir.x * TICK_HALF}
            y1={mark.point.y - mark.tickDir.y * TICK_HALF}
            x2={mark.point.x + mark.tickDir.x * TICK_HALF}
            y2={mark.point.y + mark.tickDir.y * TICK_HALF}
            stroke={markColor}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        ))}
        {diagram.marks.map((mark, i) => (
          <SvgText
            key={`marklabel-${i}`}
            x={mark.point.x + mark.tickDir.x * LABEL_GAP}
            y={mark.point.y + mark.tickDir.y * LABEL_GAP + 4}
            fill={markColor}
            fontSize={13}
            fontWeight="600"
            textAnchor="middle"
          >
            {mark.label}
          </SvgText>
        ))}
        {diagram.marks.map((mark, i) =>
          mark.valueText ? (
            <SvgText
              key={`markvalue-${i}`}
              x={mark.point.x + mark.tickDir.x * VALUE_GAP}
              y={mark.point.y + mark.tickDir.y * VALUE_GAP + 4}
              fill={markColor}
              fontSize={12}
              textAnchor="middle"
            >
              {mark.valueText}
            </SvgText>
          ) : null,
        )}
        {diagram.angles.map((angle, i) => (
          <SvgText
            key={`angle-${i}`}
            x={angle.point.x}
            y={angle.point.y}
            fill={dimColor}
            fontSize={12}
            textAnchor="middle"
          >
            {angle.text}
          </SvgText>
        ))}
        {diagram.notes.map((note, i) => (
          <SvgText
            key={`note-${i}`}
            x={note.point.x}
            y={note.point.y}
            fill={dimColor}
            fontSize={12}
            textAnchor="middle"
          >
            {note.text}
          </SvgText>
        ))}
      </Svg>
    </View>
  );
}
