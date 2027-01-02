import type { Crosshair } from '../crosshair';
import { theme } from '../theme';
import type { Frame } from './frame';

/** The pointer's guide lines and their tags on the two axes. Drawn over everything. */
export function drawCrosshair(f: Frame, { x, level, time }: Crosshair): void {
  const { ctx, dpr } = f;
  const line = Math.max(1, Math.floor(dpr));
  const offset = (line % 2) / 2; // keeps an odd-width line sharp
  const left = Math.round(x) + offset;
  const top = level ? Math.round(level.y) + offset : 0;

  ctx.save();
  ctx.strokeStyle = theme.crosshair;
  ctx.lineWidth = line;
  ctx.setLineDash([4 * dpr, 4 * dpr]);
  ctx.beginPath();
  ctx.moveTo(left, 0);
  ctx.lineTo(left, f.plotHeight + f.stripHeight);
  if (level) {
    ctx.moveTo(0, top);
    ctx.lineTo(f.plotWidth, top);
  }
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${12 * dpr}px ${theme.font}`;
  if (level) {
    ctx.fillStyle = theme.crosshairText;
    ctx.beginPath();
    ctx.arc(left, top, 3 * dpr, 0, 2 * Math.PI);
    ctx.fill();
    const width = f.width - f.plotWidth - 4 * dpr;
    drawTag(f, level.price, f.plotWidth + 2 * dpr + width / 2, level.y, width);
  }
  if (time) {
    const width = ctx.measureText(time).width + 16 * dpr;
    // Kept whole at the edges of the plot.
    const center = Math.min(f.plotWidth - width / 2, Math.max(width / 2, x));
    drawTag(f, time, center, (f.plotHeight + f.stripHeight + f.height) / 2, width);
  }
}

function drawTag(f: Frame, text: string, x: number, y: number, width: number): void {
  const { ctx, dpr } = f;
  ctx.fillStyle = theme.crosshairTag;
  ctx.beginPath();
  ctx.roundRect(Math.round(x - width / 2), Math.round(y - 10 * dpr), width, 20 * dpr, 5 * dpr);
  ctx.fill();
  ctx.fillStyle = theme.crosshairText;
  ctx.fillText(text, Math.round(x), Math.round(y));
}
