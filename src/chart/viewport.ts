/**
 * The horizontal view: which bars are on screen. All values are CSS pixels and
 * bar indexes; bar `i` covers the index range `[i, i + 1)`. Days sit next to
 * each other with no gap.
 */
import { STRETCH_PIXELS } from './priceRange';

export interface Viewport {
  /** Width of one bar slot. */
  barWidth: number;
  /** Bar index at the right edge of the plot (fractional). */
  right: number;
}

export const MIN_BAR_WIDTH = 2;
export const MAX_BAR_WIDTH = 200;
/** Wide enough for footprint cells: about 15 bars on a laptop screen, as in Figure 1. */
export const DEFAULT_BAR_WIDTH = 96;
/** Empty slots right of the last bar: room for level labels and markers. */
const RIGHT_MARGIN = 1.5;
/** Bars that can't be scrolled out of view. */
const KEEP_VISIBLE = 5;

export function initialViewport(barCount: number): Viewport {
  return { barWidth: DEFAULT_BAR_WIDTH, right: barCount + RIGHT_MARGIN };
}

/** Keeps a few bars on screen, however far the user drags or zooms. */
export function clampViewport(v: Viewport, barCount: number, plotWidth: number): Viewport {
  const barWidth = Math.min(MAX_BAR_WIDTH, Math.max(MIN_BAR_WIDTH, v.barWidth));
  const keep = Math.min(KEEP_VISIBLE, barCount);
  const min = keep;
  // The newest-bar view is always allowed, even when only a few bars fit.
  const max = Math.max(barCount - keep + plotWidth / barWidth, barCount + RIGHT_MARGIN);
  return { barWidth, right: Math.min(max, Math.max(min, v.right)) };
}

export function indexToX(v: Viewport, index: number, plotWidth: number): number {
  return plotWidth - (v.right - index) * v.barWidth;
}

export function xToIndex(v: Viewport, x: number, plotWidth: number): number {
  return v.right - (plotWidth - x) / v.barWidth;
}

/** Drag by `dx` pixels: dragging right shows earlier bars. */
export function pan(v: Viewport, dx: number): Viewport {
  return { ...v, right: v.right - dx / v.barWidth };
}

/** Scales the bar width by `factor`, keeping the bar under `x` in place. */
export function zoomAt(v: Viewport, factor: number, x: number, plotWidth: number): Viewport {
  const barWidth = Math.min(MAX_BAR_WIDTH, Math.max(MIN_BAR_WIDTH, v.barWidth * factor));
  const index = xToIndex(v, x, plotWidth);
  return { barWidth, right: index + (plotWidth - x) / barWidth };
}

/**
 * Drag on the time axis by `dx` pixels: right widens the bars, left narrows
 * them. The middle of the plot stays put, like the price axis.
 */
export function stretchTime(v: Viewport, dx: number, plotWidth: number): Viewport {
  return zoomAt(v, Math.exp(dx / STRETCH_PIXELS), plotWidth / 2, plotWidth);
}

/** Back to the default bar width, keeping the middle of the plot. */
export function resetBarWidth(v: Viewport, plotWidth: number): Viewport {
  return zoomAt(v, DEFAULT_BAR_WIDTH / v.barWidth, plotWidth / 2, plotWidth);
}

/** The bar under `x`, or null beside the data. */
export function barAt(v: Viewport, x: number, barCount: number, plotWidth: number): number | null {
  if (x < 0 || x >= plotWidth) return null;
  const index = Math.floor(xToIndex(v, x, plotWidth));
  return index >= 0 && index < barCount ? index : null;
}

/** Back to the newest bars, keeping the bar width. */
export function toNewest(v: Viewport, barCount: number): Viewport {
  return { ...v, right: initialViewport(barCount).right };
}

/** While following: brings the newest bar back if the view has cut it off. */
export function keepNewest(v: Viewport, barCount: number): Viewport {
  return v.right < barCount ? toNewest(v, barCount) : v;
}

/** While following: moves the view along as bars are added or a run restarts. */
export function followNewest(v: Viewport, oldCount: number, newCount: number): Viewport {
  return keepNewest({ ...v, right: v.right + newCount - oldCount }, newCount);
}

/** Bars at least partly on screen, as `[from, to)`. */
export function visibleRange(v: Viewport, barCount: number, plotWidth: number): [number, number] {
  const from = Math.max(0, Math.floor(xToIndex(v, 0, plotWidth)));
  const to = Math.min(barCount, Math.ceil(v.right));
  return [from, Math.max(from, to)];
}
