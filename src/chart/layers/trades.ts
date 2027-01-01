/** The trainee's entries, exits, stops, targets and strikes on the chart. */
import { formatPrice } from '../../engine';
import { priceToY } from '../scales';
import { theme } from '../theme';
import type { TradeOverlay } from '../trades';
import type { Frame } from './frame';

const LINE_COLORS = { stop: theme.down, target: theme.up, strike: theme.cross };

export function drawTrades(f: Frame, overlay: TradeOverlay): void {
  const { ctx, dpr, data } = f;
  ctx.save();
  ctx.font = `bold ${11 * dpr}px ${theme.font}`;
  ctx.textBaseline = 'middle';

  ctx.lineWidth = Math.max(1, Math.floor(dpr));
  ctx.textAlign = 'left';
  for (const line of overlay.lines) {
    const y = Math.round(priceToY(f.scale, line.price)) + 0.5;
    if (y < 0 || y > f.plotHeight) continue;
    ctx.strokeStyle = ctx.fillStyle = LINE_COLORS[line.kind];
    ctx.setLineDash([2 * dpr, 4 * dpr]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(f.plotWidth, y);
    ctx.stroke();
    // At the left, clear of the level labels and the buttons.
    ctx.fillText(`${line.text} · ${formatPrice(line.price, data.tickSize)}`, 8 * dpr, y - 7 * dpr);
  }
  ctx.setLineDash([]);

  // Marks are on the session day, which is day 0.
  const index = new Map(data.bars.flatMap((bar, i) => (bar.day === 0 ? [[bar.startSec, i]] : [])));
  const barSeconds = data.timeframe * 60;
  for (const mark of overlay.marks) {
    const i = index.get(mark.sec - (mark.sec % barSeconds));
    if (i === undefined || i < f.from || i >= f.to) continue;
    const x = f.x(i) - Math.min(f.barWidth / 2, 10 * dpr);
    const y = priceToY(f.scale, mark.price);
    const color = mark.gain ? theme.up : theme.down;
    const size = 6 * dpr;
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.beginPath();
    if (mark.kind === 'entry') {
      // An arrow from the far side, pointing the way the position leans.
      const tail = mark.up ? size : -size;
      ctx.moveTo(x, y);
      ctx.lineTo(x - size, y + tail * 1.5);
      ctx.lineTo(x + size, y + tail * 1.5);
    } else {
      ctx.arc(x, y, size * 0.7, 0, 2 * Math.PI);
    }
    ctx.fill();
    ctx.textAlign = 'right';
    const width = ctx.measureText(mark.text).width;
    ctx.fillStyle = theme.background;
    ctx.fillRect(x - size - width - 6 * dpr, y - 8 * dpr, width + 4 * dpr, 16 * dpr);
    ctx.fillStyle = color;
    ctx.fillText(mark.text, x - size - 4 * dpr, y);
  }
  ctx.restore();
}
