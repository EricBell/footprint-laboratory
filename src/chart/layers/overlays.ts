/** The EMA, VWAP and opening range high lines. They don't affect auto-fit. */
import type { OpeningRangeHigh } from '../../analytics';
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

export function drawOverlays(f: Frame, shown: ShownLines): void {
  if (f.data.orh) drawOrh(f, f.data.orh);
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

/** A dashed line across the plot, labeled at the right edge. */
function drawOrh(f: Frame, orh: OpeningRangeHigh): void {
  const { ctx, dpr } = f;
  const y = Math.round(priceToY(f.scale, orh.price));
  if (y < 0 || y > f.plotHeight) return;
  ctx.save();
  ctx.globalAlpha = orh.complete ? 1 : FORMING_ALPHA;
  ctx.strokeStyle = theme.orh;
  ctx.lineWidth = Math.max(1, Math.floor(dpr));
  ctx.setLineDash([7 * dpr, 5 * dpr]);
  ctx.beginPath();
  ctx.moveTo(0, y + 0.5);
  ctx.lineTo(f.plotWidth, y + 0.5);
  ctx.stroke();

  const text = orh.complete ? `ORH · ${formatPrice(orh.price, f.data.tickSize)}` : 'ORH forming';
  ctx.font = `bold ${11 * dpr}px ${theme.font}`;
  const width = ctx.measureText(text).width + 12 * dpr;
  let left = f.plotWidth - width - 8 * dpr;
  // Move left of the newest bar rather than cover its numbers.
  const last = f.data.bars.length - 1;
  const bar = f.data.bars[last] as (typeof f.data.bars)[number];
  const barLeft = f.x(last) - f.barWidth / 2;
  const covers =
    left < barLeft + f.barWidth &&
    left + width > barLeft &&
    y + 4 * dpr < priceToY(f.scale, bar.low) &&
    y + 21 * dpr > priceToY(f.scale, bar.high);
  if (covers) left = barLeft - width - 4 * dpr;
  ctx.setLineDash([]);
  ctx.fillStyle = theme.background;
  ctx.beginPath();
  ctx.roundRect(left, y + 4 * dpr, width, 17 * dpr, 5 * dpr);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = theme.orh;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + width / 2, y + 13 * dpr);
  ctx.restore();
}
