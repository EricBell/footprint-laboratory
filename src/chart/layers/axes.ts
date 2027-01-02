import { formatPrice } from '../../engine';
import { priceToY } from '../scales';
import { theme } from '../theme';
import type { Frame } from './frame';

/** Price axis on the right, time axis below. Drawn last: they cover the plot's overflow. */
export function drawAxes(f: Frame): void {
  const { ctx, dpr } = f;
  const line = Math.max(1, Math.floor(dpr));
  ctx.fillStyle = theme.background;
  ctx.fillRect(f.plotWidth, 0, f.width - f.plotWidth, f.height);
  ctx.fillRect(0, f.plotHeight, f.width, f.height - f.plotHeight);
  ctx.fillStyle = theme.axisLine;
  ctx.fillRect(f.plotWidth, 0, line, f.plotHeight);
  ctx.fillRect(0, f.plotHeight, f.width, line);
  if (f.stripHeight > 0) ctx.fillRect(0, f.plotHeight + f.stripHeight, f.width, line);

  ctx.font = `${Math.round(12 * dpr)}px ${theme.font}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.axisText;
  const last = f.data.bars.at(-1);
  const lastY = last ? Math.round(priceToY(f.scale, last.close)) : null;
  for (const price of f.priceTicks) {
    const y = Math.round(priceToY(f.scale, price));
    if (y < 7 * dpr) continue; // the top edge would cut it off
    // Nor one that would peek out from behind the last-price tag.
    const below = f.data.countdown ? 34 * dpr : 16 * dpr;
    if (lastY !== null && y - lastY > -16 * dpr && y - lastY < below) continue;
    ctx.fillText(formatPrice(price, f.data.tickSize), f.plotWidth + Math.round(10 * dpr), y);
  }

  drawLastPrice(f);

  ctx.textAlign = 'center';
  const middle = Math.round((f.plotHeight + f.stripHeight + f.height) / 2);
  for (const label of f.timeLabels) {
    const x = Math.round(f.x(label.index));
    // Leave out a label the left edge would cut off.
    if (x < ctx.measureText(label.text).width / 2 || x > f.plotWidth) continue;
    // Dates and whole hours stand out.
    const strong = label.day || label.text.endsWith(':00');
    ctx.fillStyle = strong ? theme.axisTextStrong : theme.axisText;
    ctx.font = `${strong ? 'bold ' : ''}${Math.round(12 * dpr)}px ${theme.font}`;
    ctx.fillText(label.text, x, middle);
  }
}

/** A dashed line at the newest price, with its tag on the price axis. */
function drawLastPrice(f: Frame): void {
  const { ctx, dpr, data } = f;
  const bar = data.bars.at(-1);
  if (!bar) return;
  const y = Math.round(priceToY(f.scale, bar.close));
  if (y < 0 || y > f.plotHeight) return;
  const color = bar.close >= bar.open ? theme.up : theme.down;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, Math.floor(dpr));
  ctx.setLineDash([5 * dpr, 4 * dpr]);
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  ctx.moveTo(0, y + 0.5);
  ctx.lineTo(f.plotWidth, y + 0.5);
  ctx.stroke();
  ctx.restore();
  // One tag, taller while a bar counts down.
  const rising = bar.close >= bar.open;
  const height = data.countdown ? 36 * dpr : 20 * dpr;
  ctx.fillStyle = rising ? theme.tagUp : theme.tagDown;
  ctx.beginPath();
  ctx.roundRect(
    f.plotWidth + 2 * dpr,
    y - 10 * dpr,
    f.width - f.plotWidth - 4 * dpr,
    height,
    5 * dpr,
  );
  ctx.fill();
  ctx.fillStyle = rising ? theme.buyText : theme.sellText;
  ctx.textAlign = 'center';
  const center = Math.round((f.plotWidth + f.width) / 2);
  ctx.font = `bold ${12 * dpr}px ${theme.font}`;
  ctx.fillText(formatPrice(bar.close, data.tickSize), center, y);
  if (data.countdown) {
    ctx.font = `${11 * dpr}px ${theme.font}`;
    ctx.fillText(data.countdown, center, y + 16 * dpr);
  }
}
