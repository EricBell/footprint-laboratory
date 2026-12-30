/**
 * Everything a layer needs to draw one frame. Coordinates are device pixels,
 * so rectangles can be snapped to whole pixels at any display scaling.
 */
import type { FootprintSettings } from '../../analytics';
import type { ChartData } from '../data';
import type { PriceScale, TimeLabel } from '../scales';

export interface Frame {
  ctx: CanvasRenderingContext2D;
  data: ChartData;
  settings: FootprintSettings;
  /** True when footprint cells are drawn in place of plain candles. */
  cells: boolean;
  /** Height of the strip between the plot and the time axis; 0 when hidden. */
  stripHeight: number;
  /** Canvas size. */
  width: number;
  height: number;
  /** The plot, left of the price axis and above the strip and time axis. */
  plotWidth: number;
  plotHeight: number;
  /** Device pixels per CSS pixel. */
  dpr: number;
  /** Visible bars, `[from, to)`. */
  from: number;
  to: number;
  barWidth: number;
  /** Horizontal center of bar `index`. */
  x(index: number): number;
  scale: PriceScale;
  priceTicks: number[];
  timeLabels: TimeLabel[];
}

/** Width of a candle body or volume column: odd or even to match the wick, so it centers. */
export function bodyWidth(frame: Frame, share: number): { body: number; wick: number } {
  const wick = Math.max(1, Math.floor(frame.dpr));
  let body = Math.max(wick, Math.floor(frame.barWidth * share));
  if ((body - wick) % 2 !== 0) body -= 1;
  return { body, wick };
}
