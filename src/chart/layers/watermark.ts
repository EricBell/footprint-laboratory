import { theme } from '../theme';
import type { Frame } from './frame';

export function drawWatermark(f: Frame): void {
  const { ctx, dpr, data } = f;
  ctx.fillStyle = theme.watermark;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const x = f.plotWidth / 2;
  const y = f.plotHeight / 2;
  ctx.font = `bold ${64 * dpr}px ${theme.font}`;
  ctx.fillText(`${data.symbol} · ${data.timeframe}m`, x, y - 14 * dpr);
  ctx.font = `${22 * dpr}px ${theme.font}`;
  ctx.fillText(data.name, x, y + 36 * dpr);
}
