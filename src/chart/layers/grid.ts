import { priceToY } from '../scales';
import { theme } from '../theme';
import type { Frame } from './frame';

export function drawGrid(f: Frame): void {
  const line = Math.max(1, Math.floor(f.dpr));
  f.ctx.fillStyle = theme.grid;
  for (const price of f.priceTicks) {
    f.ctx.fillRect(0, Math.round(priceToY(f.scale, price)), f.plotWidth, line);
  }
  for (const label of f.timeLabels) {
    const x = Math.round(f.x(label.index));
    if (x >= 0 && x < f.plotWidth) f.ctx.fillRect(x, 0, line, f.plotHeight);
  }
}
