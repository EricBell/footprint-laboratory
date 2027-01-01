/** Where each marker goes on screen, and which one is under the pointer. */
import type { Bubble, MarkerLayout } from '../analytics';
import type { ChartData } from './data';

export interface BubbleRect {
  bubble: Bubble;
  x: number;
  y: number;
  width: number;
  height: number;
  /** The candle's center and the price's height, for a leader to a moved marker. */
  anchorX: number;
  anchorY: number;
}

export interface BubbleGeometry {
  /** Visible bars, `[from, to)`. */
  from: number;
  to: number;
  barWidth: number;
  x(index: number): number;
  y(price: number): number;
  width(bubble: Bubble): number;
  height: number;
  gap: number;
}

/** Markers sit beside their candle; those that would overlap move down. */
export function placeBubbles(
  data: ChartData,
  layout: MarkerLayout,
  geometry: BubbleGeometry,
): BubbleRect[] {
  const { from, to, barWidth, height, gap } = geometry;
  const index = new Map(data.bars.map((bar, i) => [`${bar.day}:${bar.startSec}`, i]));
  const perBar = new Map<number, Bubble[]>();
  for (const bubble of data.bubbles) {
    const i = index.get(`${bubble.day}:${bubble.barStart}`);
    if (i === undefined || i < from || i >= to) continue;
    const list = perBar.get(i) ?? [];
    list.push(bubble);
    perBar.set(i, list);
  }
  const rects: BubbleRect[] = [];
  for (const [i, bubbles] of perBar) {
    const center = geometry.x(i);
    // Just over the right edge of the cells; clear of a narrow candle.
    const left = center + Math.max(barWidth / 2 - 3 * gap, gap);
    let below = -Infinity;
    for (const bubble of [...bubbles].sort((a, b) => b.price - a.price)) {
      const anchorY = geometry.y(bubble.price);
      const wanted = anchorY - height / 2;
      const stacked = layout === 'stacked' && below !== -Infinity;
      const y = stacked ? below : Math.max(wanted, below);
      below = y + height + gap;
      rects.push({
        bubble,
        x: left,
        y,
        width: geometry.width(bubble),
        height,
        anchorX: center,
        anchorY,
      });
    }
  }
  return rects;
}

/** The marker under a point; the one drawn last wins. */
export function bubbleAt(rects: readonly BubbleRect[], x: number, y: number): Bubble | null {
  for (let i = rects.length - 1; i >= 0; i--) {
    const r = rects[i] as BubbleRect;
    if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) return r.bubble;
  }
  return null;
}
