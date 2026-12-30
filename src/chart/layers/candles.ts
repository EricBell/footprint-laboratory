import { priceToY } from '../scales';
import { theme } from '../theme';
import { bodyWidth, type Frame } from './frame';

export function drawCandles(f: Frame): void {
  const { body, wick } = bodyWidth(f, 0.7);
  const y = (price: number) => Math.round(priceToY(f.scale, price));
  for (let i = f.from; i < f.to; i++) {
    const bar = f.data.bars[i];
    if (!bar) continue;
    const wickLeft = Math.round(f.x(i) - wick / 2);
    f.ctx.fillStyle = bar.close >= bar.open ? theme.up : theme.down;
    f.ctx.fillRect(wickLeft, y(bar.high), wick, Math.max(wick, y(bar.low) - y(bar.high)));
    const top = y(Math.max(bar.open, bar.close));
    const bottom = y(Math.min(bar.open, bar.close));
    f.ctx.fillRect(wickLeft - (body - wick) / 2, top, body, Math.max(wick, bottom - top));
  }
}
