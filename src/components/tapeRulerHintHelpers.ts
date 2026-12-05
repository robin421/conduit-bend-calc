/**
 * 卷尺 1/16" 刻度指示器纯逻辑：
 * 取任意英寸数值的小数部分，四舍五入至最近 1/16"（0..16）。
 */
export function sixteenthsTickFromInches(inches: number | null | undefined): number | null {
  if (inches === null || inches === undefined || !Number.isFinite(inches) || inches < 0) {
    return null;
  }
  const totalSixteenths = Math.round(inches * 16);
  return ((totalSixteenths % 16) + 16) % 16;
}
