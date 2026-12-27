import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import Svg, {
  Circle,
  G,
  Line,
  Path,
  Polygon,
  Rect,
  Text as SvgText,
} from 'react-native-svg';

import type {
  DiagramInput,
  DiagramLabels,
  DiagramText,
} from '../calculators/diagrams/diagrams.ts';
import {
  DIAGRAM_TICK_HALF,
  buildBendDiagram,
  estimateTextWidth,
} from '../calculators/diagrams/diagrams.ts';
import { useI18n } from '../i18n';
import { useTheme } from '../theme.ts';

interface BendDiagramProps {
  /** 图解输入（引擎计算结果）；null 时渲染空占位，不 crash */
  input: DiagramInput | null;
  /** 图解高度：默认 210pt（含上层成品工程图 + 下层直管打点下尺条） */
  height?: number;
  /** 是否显示 CAD 细网格背景，默认 true */
  showGrid?: boolean;
}

const GRID_STEP = 14;

/** 带圆角胶囊底的文字标注（确保任何细辅助线绝不劈开文字）。 */
function PillLabel({
  x,
  y,
  text,
  fontSize = 10.5,
  bg,
  border,
  color,
  bold = false,
}: {
  x: number;
  y: number;
  text: string;
  fontSize?: number;
  bg: string;
  border: string;
  color: string;
  bold?: boolean;
}) {
  const padX = 5;
  const w = Math.max(22, estimateTextWidth(text, fontSize) + padX * 2);
  const h = fontSize + 6;
  return (
    <G>
      <Rect
        x={x - w / 2}
        y={y - h + 3}
        width={w}
        height={h}
        rx={4}
        fill={bg}
        stroke={border}
        strokeWidth={0.9}
      />
      <SvgText
        x={x}
        y={y}
        fill={color}
        fontSize={fontSize}
        fontWeight={bold ? '700' : '600'}
        textAnchor="middle"
      >
        {text}
      </SvgText>
    </G>
  );
}

/**
 * v2.0 双视图 CAD 工程图纸渲染组件（只渲染，不做数学）：
 * - CAD 细网格底图 + 真实障碍物参照
 * - 双壁金属线管（深外描边 + 金属灰管芯）+ 高亮弯弧段与弯点环
 * - 带胶囊底的防压线尺寸/角度/注释标注
 * - 底部平放直管打点下尺条（0" 管端 → M1..Mn 红/黄刻线 + 弯管器朝向箭头）
 */
export default function BendDiagram({
  input,
  height = 210,
  showGrid = true,
}: BendDiagramProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(0);
  const containerRef = useRef<View>(null);
  // onLayout 晚于首帧才到，图会先按估算宽度画、再整体挪几像素；挂载时先同步量好，首帧就画对。
  useLayoutEffect(() => {
    containerRef.current?.measure((_x, _y, measured) => {
      if (measured > 0) setContainerWidth(measured);
    });
  }, []);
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
      obstacle: t('diagram.obstacle'),
      shoeUp: t('diagram.shoeUp'),
      rotate180: t('diagram.rotate180'),
      notch: t('diagram.notch'),
      arrow: t('diagram.arrow'),
      hook: t('diagram.hook'),
      center: t('diagram.center'),
      stub: t('diagram.stub'),
      takeUp: t('diagram.takeUp'),
      mark: t('diagram.mark'),
    }),
    [t],
  );

  const diagram = useMemo(
    () =>
      input
        ? buildBendDiagram({ ...input, labels: input.labels ?? labels }, width, height)
        : null,
    [input, labels, width, height],
  );

  const gridLines = useMemo(() => {
    if (!showGrid || !diagram) return { xs: [] as number[], ys: [] as number[] };
    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = GRID_STEP; x < diagram.width; x += GRID_STEP) xs.push(x);
    for (let y = GRID_STEP; y < diagram.height; y += GRID_STEP) ys.push(y);
    return { xs, ys };
  }, [diagram, showGrid]);

  if (!diagram) {
    return (
      <View
        ref={containerRef}
        style={{ height, backgroundColor: theme.colors.diagramCanvas }}
        onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
      />
    );
  }

  const c = theme.colors;
  const badgeStyleFor = (item: DiagramText) => {
    if (item.tone === 'angle') {
      return {
        bg: c.controlAccent,
        border: c.controlAccent,
        color: c.onControlAccent,
        bold: true,
      };
    }
    if (item.tone === 'accent') {
      return {
        bg: theme.scheme === 'dark' ? '#1E2D3D' : '#FFF7D6',
        border: c.accent,
        color: theme.scheme === 'dark' ? c.accent : c.onControlAccent,
        bold: true,
      };
    }
    return {
      bg: c.diagramBadgeBg,
      border: c.diagramBadgeBorder,
      color: c.diagramBadgeText,
      bold: false,
    };
  };

  return (
    <View
      ref={containerRef}
      style={{
        height,
        backgroundColor: c.diagramCanvas,
        borderRadius: theme.radius,
        overflow: 'hidden',
      }}
      onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
    >
      <Svg
        width={diagram.width}
        height={diagram.height}
        viewBox={`0 0 ${diagram.width} ${diagram.height}`}
      >
        {/* 1. CAD 网格底图 */}
        <Rect x={0} y={0} width={diagram.width} height={diagram.height} fill={c.diagramCanvas} />
        {gridLines.xs.map((x) => (
          <Line
            key={`gx-${x}`}
            x1={x}
            y1={0}
            x2={x}
            y2={diagram.height}
            stroke={c.diagramGrid}
            strokeWidth={0.75}
          />
        ))}
        {gridLines.ys.map((y) => (
          <Line
            key={`gy-${y}`}
            x1={0}
            y1={y}
            x2={diagram.width}
            y2={y}
            stroke={c.diagramGrid}
            strokeWidth={0.75}
          />
        ))}

        {/* 2. 物理参照物（障碍物矩形 / 圆管 / 地面墙线 / 3D 线框盒） */}
        {diagram.obstacles.map((obs, idx) => {
          if (obs.kind === 'rect') {
            return (
              <G key={`obs-${idx}`}>
                <Rect
                  x={obs.x}
                  y={obs.y}
                  width={obs.width}
                  height={obs.height}
                  rx={3}
                  fill={c.diagramObstacleFill}
                  stroke={c.diagramObstacleStroke}
                  strokeWidth={1.1}
                  strokeDasharray="4,3"
                />
                {obs.label ? (
                  <SvgText
                    x={obs.x + obs.width / 2}
                    y={obs.y + obs.height / 2 + 3.5}
                    fill={c.diagramDimLine}
                    fontSize={9.5}
                    fontWeight="700"
                    letterSpacing={0.6}
                    textAnchor="middle"
                  >
                    {obs.label}
                  </SvgText>
                ) : null}
              </G>
            );
          }
          if (obs.kind === 'circle') {
            return (
              <G key={`obs-${idx}`}>
                <Circle
                  cx={obs.cx}
                  cy={obs.cy}
                  r={obs.r}
                  fill={c.diagramObstacleFill}
                  stroke={c.diagramObstacleStroke}
                  strokeWidth={1.5}
                />
                <Circle
                  cx={obs.cx}
                  cy={obs.cy}
                  r={Math.max(4, obs.r - 3.5)}
                  fill="none"
                  stroke={c.diagramObstacleStroke}
                  strokeOpacity={0.45}
                  strokeWidth={1}
                />
              </G>
            );
          }
          if (obs.kind === 'polygon') {
            return (
              <Polygon
                key={`obs-${idx}`}
                points={obs.points}
                fill={obs.filled ? c.diagramObstacleFill : 'none'}
                fillOpacity={obs.filled ? 0.65 : 0}
                stroke={c.diagramObstacleStroke}
                strokeWidth={1}
                strokeDasharray={obs.dashed ? '3,3' : undefined}
              />
            );
          }
          return (
            <Line
              key={`obs-${idx}`}
              x1={obs.x1}
              y1={obs.y1}
              x2={obs.x2}
              y2={obs.y2}
              stroke={c.diagramObstacleStroke}
              strokeWidth={1}
              strokeDasharray={obs.dashed ? '4,3' : undefined}
            />
          );
        })}

        {/* 3. 双壁金属线管：深外描边 + 内部管壁灰芯 */}
        <Path
          d={diagram.conduitPath}
          stroke={c.diagramConduitStroke}
          strokeWidth={8}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d={diagram.conduitPath}
          stroke={c.diagramConduitFill}
          strokeWidth={4.5}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 4. 弯弧高亮段 + 弯点聚焦圆环 */}
        {diagram.bendArcs.map((arc, idx) => {
          const stroke =
            arc.tone === 'primary' ? c.diagramArcPrimary : c.diagramArcSecondary;
          return (
            <G key={`arc-${idx}`}>
              <Path
                d={arc.d}
                stroke={stroke}
                strokeWidth={3.2}
                strokeDasharray="5,2.5"
                fill="none"
                strokeLinecap="round"
              />
              <Circle
                cx={arc.point.x}
                cy={arc.point.y}
                r={5.2}
                fill={c.diagramCanvas}
                stroke={stroke}
                strokeWidth={2.2}
              />
            </G>
          );
        })}

        {/* 5. 尺寸线 + 胶囊标注 */}
        {diagram.dimensions.map((dim, idx) => (
          <G key={`dim-${idx}`}>
            <Line
              x1={dim.from.x}
              y1={dim.from.y}
              x2={dim.to.x}
              y2={dim.to.y}
              stroke={c.diagramDimLine}
              strokeWidth={1.1}
            />
            <Circle cx={dim.from.x} cy={dim.from.y} r={2} fill={c.diagramDimLine} />
            <Circle cx={dim.to.x} cy={dim.to.y} r={2} fill={c.diagramDimLine} />
            <PillLabel
              x={dim.labelAt.x}
              y={dim.labelAt.y}
              text={dim.label}
              fontSize={10.5}
              bg={c.diagramBadgeBg}
              border={c.diagramBadgeBorder}
              color={c.diagramBadgeText}
              bold
            />
          </G>
        ))}

        {/* 6. 成品图弯点红刻线 */}
        {diagram.marks.map((mark, idx) => (
          <Line
            key={`tick-${idx}`}
            x1={mark.point.x - mark.tickDir.x * DIAGRAM_TICK_HALF}
            y1={mark.point.y - mark.tickDir.y * DIAGRAM_TICK_HALF}
            x2={mark.point.x + mark.tickDir.x * DIAGRAM_TICK_HALF}
            y2={mark.point.y + mark.tickDir.y * DIAGRAM_TICK_HALF}
            stroke={c.diagramMark}
            strokeWidth={2}
            strokeLinecap="round"
          />
        ))}

        {/* 7. 角度胶囊 & 工程注释胶囊 */}
        {diagram.angles.map((angle, idx) => {
          const st = badgeStyleFor(angle);
          return (
            <PillLabel
              key={`angle-${idx}`}
              x={angle.point.x}
              y={angle.point.y}
              text={angle.text}
              fontSize={10.5}
              bg={st.bg}
              border={st.border}
              color={st.color}
              bold={st.bold}
            />
          );
        })}
        {diagram.notes.map((note, idx) => {
          const st = badgeStyleFor(note);
          return (
            <PillLabel
              key={`note-${idx}`}
              x={note.point.x}
              y={note.point.y}
              text={note.text}
              fontSize={10}
              bg={st.bg}
              border={st.border}
              color={st.color}
              bold={st.bold}
            />
          );
        })}

        {/* 8. 下层：平放直管打点下尺条（Flat Pipe Layout Strip） */}
        {diagram.pipeStrip ? (
          <G>
            {/* 分隔虚线 */}
            <Line
              x1={8}
              y1={diagram.pipeStrip.dividerY}
              x2={diagram.width - 8}
              y2={diagram.pipeStrip.dividerY}
              stroke={c.border}
              strokeWidth={1}
              strokeDasharray="4,3"
            />
            {/* 0" 管口端线 */}
            <Line
              x1={diagram.pipeStrip.pipeStartX}
              y1={diagram.pipeStrip.pipeY - 9}
              x2={diagram.pipeStrip.pipeStartX}
              y2={diagram.pipeStrip.pipeY + 9}
              stroke={c.diagramDimLine}
              strokeWidth={1.6}
            />
            <SvgText
              x={diagram.pipeStrip.pipeStartX}
              y={diagram.pipeStrip.pipeY - 12}
              fill={c.diagramDimLine}
              fontSize={9.5}
              fontWeight="700"
              textAnchor="middle"
            >
              {diagram.pipeStrip.zeroLabel}
            </SvgText>

            {/* 平放直管管体 */}
            <Line
              x1={diagram.pipeStrip.pipeStartX}
              y1={diagram.pipeStrip.pipeY}
              x2={diagram.pipeStrip.pipeEndX}
              y2={diagram.pipeStrip.pipeY}
              stroke={c.diagramConduitStroke}
              strokeWidth={6.5}
              strokeLinecap="butt"
            />
            <Line
              x1={diagram.pipeStrip.pipeStartX + 1}
              y1={diagram.pipeStrip.pipeY}
              x2={diagram.pipeStrip.pipeEndX - 1}
              y2={diagram.pipeStrip.pipeY}
              stroke={c.diagramConduitFill}
              strokeWidth={3.8}
              strokeLinecap="butt"
            />

            {/* 每个打点刻度 + 上方卷尺读数胶囊 + 下方弯管器朝向符号 */}
            {diagram.pipeStrip.marks.map((pm, idx) => {
              const tickColor =
                pm.tone === 'mark' ? c.diagramMark : c.diagramArcSecondary;
              const py = diagram.pipeStrip!.pipeY;
              return (
                <G key={`pm-${idx}`}>
                  <Line
                    x1={pm.x}
                    y1={py - 10}
                    x2={pm.x}
                    y2={py + 10}
                    stroke={tickColor}
                    strokeWidth={2.2}
                    strokeLinecap="round"
                  />
                  {/* 上方读数胶囊 */}
                  <PillLabel
                    x={pm.x}
                    y={py - 14}
                    text={pm.label}
                    fontSize={9.5}
                    bg={c.diagramBadgeBg}
                    border={tickColor}
                    color={tickColor}
                    bold
                  />
                  {/* 下方弯管器基准符号（up=^ / down=v / notch=△） */}
                  {pm.orientation === 'up' ? (
                    <Path
                      d={`M ${pm.x - 4} ${py + 17} L ${pm.x} ${py + 12.5} L ${pm.x + 4} ${py + 17}`}
                      stroke={c.diagramBadgeText}
                      strokeWidth={1.6}
                      fill="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : pm.orientation === 'down' ? (
                    <Path
                      d={`M ${pm.x - 4} ${py + 12.5} L ${pm.x} ${py + 17} L ${pm.x + 4} ${py + 12.5}`}
                      stroke={c.diagramBadgeText}
                      strokeWidth={1.6}
                      fill="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : (
                    <Polygon
                      points={`${pm.x},${py + 12} ${pm.x - 4.2},${py + 17.5} ${pm.x + 4.2},${py + 17.5}`}
                      fill="none"
                      stroke={tickColor}
                      strokeWidth={1.4}
                    />
                  )}
                  <SvgText
                    x={pm.x}
                    y={py + 27}
                    fill={c.diagramDimLine}
                    fontSize={8.5}
                    fontWeight="700"
                    textAnchor="middle"
                  >
                    {pm.subLabel}
                  </SvgText>
                </G>
              );
            })}
          </G>
        ) : null}
      </Svg>
    </View>
  );
}
