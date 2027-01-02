/** Drill answers marked on a replay, above the price they asked about. */
import { priceToY } from '../scales';
import { theme } from '../theme';
import type { Frame } from './frame';

export function drawNotes(f: Frame): void {
  const { ctx, dpr } = f;
  ctx.save();
  ctx.font = `bold ${11 * dpr}px ${theme.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const note of f.data.notes) {
    if (note.index < f.from || note.index >= f.to) continue;
    const x = f.x(note.index);
    const y = priceToY(f.scale, note.price) - 34 * dpr;
    const width = ctx.measureText(note.text).width + 10 * dpr;
    ctx.fillStyle = theme.background;
    ctx.fillRect(x - width / 2, y - 9 * dpr, width, 18 * dpr);
    ctx.strokeStyle = ctx.fillStyle = note.right ? theme.up : theme.down;
    ctx.strokeRect(x - width / 2, y - 9 * dpr, width, 18 * dpr);
    ctx.fillText(note.text, x, y);
  }
  ctx.restore();
}
