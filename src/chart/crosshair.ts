/** What the crosshair shows for a pointer position (Figure 1). Device pixels. */
import { formatPrice } from '../engine';
import type { Frame } from './layers/frame';
import { dateTimeLabel, yToPrice } from './scales';

export interface Crosshair {
  /** The vertical line. */
  x: number;
  /** The horizontal line and its price; null over the strip. */
  level: { y: number; price: string } | null;
  /** The date and start time of the bar under the pointer; null with no bar there. */
  time: string | null;
}

type CrosshairFrame = Pick<
  Frame,
  'data' | 'scale' | 'plotWidth' | 'plotHeight' | 'stripHeight' | 'x'
>;

/** Null over the price or time axis, or off the chart. `index` is the bar under the pointer. */
export function crosshairAt(
  pointer: { x: number; y: number },
  f: CrosshairFrame,
  index: number | null,
): Crosshair | null {
  const { x, y } = pointer;
  if (x < 0 || x >= f.plotWidth || y < 0 || y >= f.plotHeight + f.stripHeight) return null;
  const bar = index === null ? undefined : f.data.bars[index];
  // Snapped to the bar's center, unless the edge of the plot has cut that off.
  const center = index === null ? x : f.x(index);
  return {
    x: center >= 0 && center < f.plotWidth ? center : x,
    level:
      y < f.plotHeight
        ? { y, price: formatPrice(Math.round(yToPrice(f.scale, y)), f.data.tickSize) }
        : null,
    time: bar ? dateTimeLabel(f.data.dates.get(bar.day) as string, bar.startSec) : null,
  };
}
