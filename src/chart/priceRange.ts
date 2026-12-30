/**
 * The vertical view: which prices are on screen. The chart fits it to the
 * visible candles (auto-fit) until the user stretches the price axis.
 */

/** Ticks mapped to the bottom and top of the price area. */
export interface PriceRange {
  low: number;
  high: number;
}

export const MIN_SPAN_TICKS = 5;
export const MAX_SPAN_TICKS = 100_000;
/**
 * The least auto-fit shows when fitting today alone, so that the first seconds
 * of the day aren't blown up to fill the plot.
 */
export const MIN_TODAY_SPAN_TICKS = 40;
/** Dragging an axis this many pixels changes its scale by a factor of e. */
export const STRETCH_PIXELS = 200;

/** Auto-fit: the range of the bars `[from, to)`, or null if there are none. */
export function fitRange(
  bars: readonly { low: number; high: number }[],
  from: number,
  to: number,
): PriceRange | null {
  let low = Infinity;
  let high = -Infinity;
  for (let i = from; i < to; i++) {
    const bar = bars[i];
    if (!bar) continue;
    low = Math.min(low, bar.low);
    high = Math.max(high, bar.high);
  }
  return low > high ? null : { low, high: Math.max(high, low + 1) };
}

/**
 * Auto-fit for the chart: while any of today's bars (day 0) are among `[from,
 * to)`, only they are fitted, so a gap from the previous day doesn't squeeze
 * them. Earlier days may then run off the plot.
 */
export function autoFitRange(
  bars: readonly { day: number; low: number; high: number }[],
  from: number,
  to: number,
): PriceRange | null {
  let today = from;
  while (today < to && bars[today]?.day !== 0) today++;
  if (today >= to) return fitRange(bars, from, to);
  const range = fitRange(bars, today, to);
  if (!range || range.high - range.low >= MIN_TODAY_SPAN_TICKS) return range;
  const middle = (range.low + range.high) / 2;
  return { low: middle - MIN_TODAY_SPAN_TICKS / 2, high: middle + MIN_TODAY_SPAN_TICKS / 2 };
}

/**
 * Drag on the price axis by `dy` pixels: down compresses the candles (more
 * prices on screen), up stretches them. The middle price stays put.
 */
export function stretchRange(range: PriceRange, dy: number): PriceRange {
  const span = (range.high - range.low) * Math.exp(dy / STRETCH_PIXELS);
  const half = Math.min(MAX_SPAN_TICKS, Math.max(MIN_SPAN_TICKS, span)) / 2;
  const middle = (range.low + range.high) / 2;
  return { low: middle - half, high: middle + half };
}

/**
 * Drag on the plot by `dy` pixels, where the range is `height` pixels tall:
 * the candles follow the pointer.
 */
export function shiftRange(range: PriceRange, dy: number, height: number): PriceRange {
  const ticks = (dy / height) * (range.high - range.low);
  return { low: range.low + ticks, high: range.high + ticks };
}
