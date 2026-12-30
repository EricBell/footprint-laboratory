import { theme } from '../theme';
import { bodyWidth, type Frame } from './frame';

/** Share of the plot height the largest visible volume reaches. */
const HEIGHT_SHARE = 0.18;

export function drawVolumeBars(f: Frame): void {
  let max = 0;
  for (let i = f.from; i < f.to; i++) max = Math.max(max, f.data.bars[i]?.volume ?? 0);
  if (max === 0) return;
  const { body } = bodyWidth(f, 0.85);
  for (let i = f.from; i < f.to; i++) {
    const bar = f.data.bars[i];
    if (!bar) continue;
    const height = Math.max(1, Math.round((bar.volume / max) * f.plotHeight * HEIGHT_SHARE));
    f.ctx.fillStyle = bar.close >= bar.open ? theme.volumeUp : theme.volumeDown;
    f.ctx.fillRect(Math.round(f.x(i) - body / 2), f.plotHeight - height, body, height);
  }
}
