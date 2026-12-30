/**
 * The horizontal view: which bars are on screen. All values are CSS pixels and
 * bar indexes; bar `i` covers the index range `[i, i + 1)`. Days sit next to
 * each other with no gap.
 */
export interface Viewport {
  /** Width of one bar slot. */
  barWidth: number;
  /** Bar index at the right edge of the plot (fractional). */
  right: number;
}

export const MIN_BAR_WIDTH = 2;
export const MAX_BAR_WIDTH = 200;
export const DEFAULT_BAR_WIDTH = 12;
/** Empty slots right of the last bar in the starting view. */
const RIGHT_MARGIN = 3;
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
  const max = Math.max(min, barCount - keep + plotWidth / barWidth);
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

/** Bars at least partly on screen, as `[from, to)`. */
export function visibleRange(v: Viewport, barCount: number, plotWidth: number): [number, number] {
  const from = Math.max(0, Math.floor(xToIndex(v, 0, plotWidth)));
  const to = Math.min(barCount, Math.ceil(v.right));
  return [from, Math.max(from, to)];
}
