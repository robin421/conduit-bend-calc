import { View } from 'react-native';
import Svg, { Line, Polygon } from 'react-native-svg';

import { useTheme } from '../theme';
import { sixteenthsTickFromInches } from './tapeRulerHintHelpers';

interface TapeRulerHintProps {
  /** 要标示分数格位的英寸数值 */
  inches: number | null | undefined;
  width?: number;
  height?: number;
}

const TICKS = Array.from({ length: 17 }, (_, i) => i);

/**
 * 微型 1/16" 卷尺刻度直读条（对照 Stitch 遥测卡右下角）：
 * - 16 等分卷尺线（0 / 1/2 / 1 最长，1/4 / 3/4 次长，1/8 中等，1/16 短线）；
 * - 安全黄小三角直接指向当前结果的 1/16" 刻度位，工地瞄一眼卷尺即可划线。
 */
export default function TapeRulerHint({
  inches,
  width = 128,
  height = 24,
}: TapeRulerHintProps) {
  const theme = useTheme();
  const activeTick = sixteenthsTickFromInches(inches);
  if (activeTick === null) {
    return null;
  }

  const padX = 5;
  const usableW = width - padX * 2;
  const baseY = 9;
  const step = usableW / 16;
  const activeX = padX + activeTick * step;

  return (
    <View style={{ width, height }} accessible={false} importantForAccessibility="no">
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {/* 顶部基准横线 */}
        <Line
          x1={padX}
          y1={baseY}
          x2={width - padX}
          y2={baseY}
          stroke="rgba(185, 204, 224, 0.35)"
          strokeWidth={1}
        />
        {/* 17 条刻度线 (0/16 .. 16/16) */}
        {TICKS.map((idx) => {
          const x = padX + idx * step;
          const isMajor = idx === 0 || idx === 8 || idx === 16;
          const isQuarter = idx === 4 || idx === 12;
          const isEighth = idx % 2 === 0;
          const tickH = isMajor ? 12 : isQuarter ? 9.5 : isEighth ? 7.5 : 5.5;
          const isActive = idx === activeTick;
          return (
            <Line
              key={idx}
              x1={x}
              y1={baseY}
              x2={x}
              y2={baseY + tickH}
              stroke={
                isActive
                  ? theme.colors.accent
                  : isMajor
                    ? 'rgba(255, 255, 255, 0.72)'
                    : 'rgba(185, 204, 224, 0.42)'
              }
              strokeWidth={isActive ? 2 : isMajor ? 1.3 : 1}
              strokeLinecap="round"
            />
          );
        })}
        {/* 安全黄指示小三角 */}
        <Polygon
          points={`${activeX},${baseY - 1.5} ${activeX - 3.5},${baseY - 6.5} ${activeX + 3.5},${baseY - 6.5}`}
          fill={theme.colors.accent}
        />
      </Svg>
    </View>
  );
}
