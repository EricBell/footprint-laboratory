/**
 * The EMA, VWAP, support, resistance and opening range lines. They don't
 * affect auto-fit.
 */
import { formatPrice } from '../../engine';
import { priceToY } from '../scales';
import { theme } from '../theme';
import type { Frame } from './frame';

/** Which of the optional lines to draw. */
export interface ShownLines {
  ema: boolean;
  vwap: boolean;
}

const FORMING_ALPHA = 0.45;
/** Faint enough to read candles through. */
const ZONE_ALPHA = 0.14;

export function drawOverlays(f: Frame, shown: ShownLines): void {
  drawHorizontals(f);
  if (shown.vwap) drawLine(f, f.data.vwap, theme.vwap);
  if (shown.ema) drawLine(f, f.data.ema, theme.ema);
}

/** Through the middle of each bar, one bar past both edges of the view. */
function drawLine(f: Frame, values: readonly (number | null)[], color: string): void {
  const { ctx, dpr } = f;
  const points: [number, number][] = [];
  for (let i = Math.max(0, f.from - 1); i < Math.min(values.length, f.to + 1); i++) {
    const value = values[i];
    if (value != null) points.push([f.x(i), priceToY(f.scale, value)]);
  }
  const [first] = points;
  if (!first) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5 * dpr;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (points.length === 1) {
    // Today's first bar: a dot, since there is no line yet.
    ctx.arc(first[0], first[1], 2 * dpr, 0, 2 * Math.PI);
    ctx.fill();
  } else {
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.stroke();
  }
  ctx.restore();
}

interface Horizontal {
  y: number;
  text: string;
  color: string;
  alpha: number;
}

/**
 * ORH, ORL and the zones: a dashed line across the plot for ORH, ORL and each
 * touch line, labeled at the right.
 */
function drawHorizontals(f: Frame): void {
  const { openingRange, zones, tickSize } = f.data;
  const line = (price: number, text: string, color: string, alpha = 1): Horizontal => ({
    y: Math.round(priceToY(f.scale, price)),
    text,
    color,
    alpha,
  });
  const lines = [
    ...(openingRange
      ? (
          [
            ['ORH', openingRange.high],
            ['ORL', openingRange.low],
          ] as const
        ).map(([name, price]) =>
          line(
            price,
            openingRange.complete ? `${name} · ${formatPrice(price, tickSize)}` : `${name} forming`,
            theme.orh,
            openingRange.complete ? 1 : FORMING_ALPHA,
          ),
        )
      : []),
    ...zones.map(({ line: price, side, hits, strength }) => {
      const label = `${side.toUpperCase()} · ${formatPrice(price, tickSize)}`;
      // Only `?debug` gives a strength.
      const note = strength && ` · ${hits}× ${strength === 'major' ? 'MAJOR' : 'minor'}`;
      return line(price, label + (note ?? ''), theme.level);
    }),
  ].filter(({ y }) => y >= 0 && y <= f.plotHeight);

  const { ctx, dpr } = f;
  ctx.save();
  // The zones: a band to the far side of each touch line.
  ctx.globalAlpha = ZONE_ALPHA;
  ctx.fillStyle = theme.level;
  for (const { low, high } of zones) {
    // Whole ticks: each price covers half a tick either side.
    const top = Math.max(0, priceToY(f.scale, high + 0.5));
    const bottom = Math.min(f.plotHeight, priceToY(f.scale, low - 0.5));
    if (bottom > top) ctx.fillRect(0, top, f.plotWidth, bottom - top);
  }
  ctx.setLineDash([7 * dpr, 5 * dpr]);
  for (const { y, color, alpha } of lines) {
    ctx.lineWidth = Math.max(1, Math.floor((color === theme.orh ? 2 : 1) * dpr));
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(f.plotWidth, y + 0.5);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  drawLabels(f, lines);
  ctx.restore();
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

/** Each label sits under its line, moved left past the newest bar and other labels. */
function drawLabels(f: Frame, lines: readonly Horizontal[]): void {
  const { ctx, dpr } = f;
  const last = f.data.bars.length - 1;
  const bar = f.data.bars[last] as (typeof f.data.bars)[number];
  const top = priceToY(f.scale, bar.high);
  const newest: Box = {
    left: f.x(last) - f.barWidth / 2,
    top,
    width: f.barWidth,
    height: priceToY(f.scale, bar.low) - top,
  };
  const placed: Box[] = [newest];
  ctx.font = `bold ${11 * dpr}px ${theme.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const { y, text, color, alpha } of lines) {
    const width = ctx.measureText(text).width + 12 * dpr;
    const box = { left: f.plotWidth - width - 8 * dpr, top: y + 4 * dpr, width, height: 17 * dpr };
    for (let hit; (hit = placed.find((other) => overlaps(box, other)));) {
      box.left = hit.left - width - 4 * dpr;
    }
    placed.push(box);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = theme.background;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.roundRect(box.left, box.top, box.width, box.height, 5 * dpr);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(text, box.left + width / 2, y + 13 * dpr);
  }
}
