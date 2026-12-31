import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, requireNativeComponent, UIManager, View, useWindowDimensions, type ViewProps } from 'react-native';
import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';

import { buildBendDiagram, type DiagramInput, type DiagramLabels } from '../calculators/diagrams/diagrams.ts';
import { buildDiagramScene, type DiagramCommand } from '../calculators/diagrams/diagramScene.ts';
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

const DiagramCanvas = Platform.OS === 'android' && UIManager.hasViewManagerConfig('BendDiagramCanvas')
  ? requireNativeComponent<ViewProps & { scene: string }>('BendDiagramCanvas')
  : null;

function svgShape(command: DiagramCommand, index: number) {
  if (command.kind === 'text') {
    return (
      <SvgText key={index} x={command.x} y={command.y} fill={command.fill} fontSize={command.size}
        fontWeight={command.bold ? '700' : '600'} letterSpacing={command.letterSpacing} textAnchor="middle">
        {command.text}
      </SvgText>
    );
  }
  const paint = {
    fill: command.fill ?? 'none',
    fillOpacity: command.fillOpacity,
    stroke: command.stroke,
    strokeOpacity: command.strokeOpacity,
    strokeWidth: command.strokeWidth,
    strokeDasharray: command.dash,
    strokeLinecap: command.round ? 'round' as const : 'butt' as const,
    strokeLinejoin: command.round ? 'round' as const : 'miter' as const,
  };
  switch (command.kind) {
    case 'rect':
      return <Rect key={index} {...paint} x={command.x} y={command.y} width={command.width}
        height={command.height} rx={command.rx} />;
    case 'circle':
      return <Circle key={index} {...paint} cx={command.cx} cy={command.cy} r={command.r} />;
    case 'path':
      return <Path key={index} {...paint} d={command.d} />;
  }
}

export default memo(function BendDiagram({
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

  const drawing = useMemo(() => {
    if (!diagram) return null;
    const commands = buildDiagramScene(diagram, theme.colors, theme.scheme === 'dark', showGrid);
    if (DiagramCanvas) {
      return <DiagramCanvas style={{ width: diagram.width, height: diagram.height }} scene={JSON.stringify(commands)} />;
    }
    return (
      <Svg width={diagram.width} height={diagram.height} viewBox={`0 0 ${diagram.width} ${diagram.height}`}>
        {commands.map(svgShape)}
      </Svg>
    );
  }, [diagram, theme, showGrid]);

  return (
    <View
      ref={containerRef}
      style={{ height, backgroundColor: theme.colors.diagramCanvas, borderRadius: theme.radius, overflow: 'hidden' }}
      onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
    >
      {drawing}
    </View>
  );
});
