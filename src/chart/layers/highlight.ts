/** The candles an answered drill was about, and its price. */
import { priceToY } from '../scales';
import { theme } from '../theme';
import type { Frame } from './frame';

export function drawHighlight(f: Frame): void {
  const span = f.data.highlight;
  if (!span || span.to < f.from || span.from >= f.to) return;
  const { ctx, dpr } = f;
  const left = f.x(span.from) - f.barWidth / 2;
  const width = f.x(span.to) + f.barWidth / 2 - left;
  ctx.save();
  ctx.fillStyle = theme.highlight;
  ctx.globalAlpha = 0.09;
  ctx.fillRect(left, 0, width, f.plotHeight);
  ctx.globalAlpha = 0.9;
  ctx.fillRect(left, Math.round(priceToY(f.scale, span.price)), width, 2 * dpr);
  ctx.restore();
}
