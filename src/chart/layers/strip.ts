/** Vol, Δ, Δ%, CVD, Max and Min under each bar. */
import type { StripCell } from '../../analytics';
import { formatDelta, formatVolume } from '../format';
import { STRIP_ROW_HEIGHT, stripRows, type StripRow } from '../layout';
import { theme } from '../theme';
import type { Frame } from './frame';

const signColor = (n: number) => (n >= 0 ? theme.up : theme.down);

function value(row: StripRow, c: StripCell): [text: string, color: string] {
  switch (row) {
    case 'Vol':
      return [formatVolume(c.volume), theme.axisText];
    case 'Δ':
      return [formatDelta(c.delta), signColor(c.delta)];
    case 'Δ%': {
      const percent = Math.round(c.deltaRatio * 100);
      return [`${percent > 0 ? '+' : ''}${percent}%`, signColor(c.delta)];
    }
    case 'CVD':
      return [formatDelta(c.cvd), theme.cvd];
    case 'Max':
      return [formatDelta(c.max), signColor(c.max)];
    case 'Min':
      return [formatDelta(c.min), signColor(c.min)];
  }
}

/** Drawn below the plot, over the axis background. */
export function drawStrip(f: Frame): void {
  if (f.stripHeight === 0) return;
  const { ctx, dpr } = f;
  const rows = stripRows(f.settings);
  const rowY = (r: number) => f.plotHeight + (3 + STRIP_ROW_HEIGHT * (r + 0.5)) * dpr;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, f.plotHeight + dpr, f.plotWidth, f.stripHeight - dpr);
  ctx.clip();
  ctx.font = `600 ${11 * dpr}px ${theme.font}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  for (let i = f.from; i < f.to; i++) {
    const cell = f.data.strip[i];
    if (!cell) continue;
    rows.forEach((row, r) => {
      const [text, color] = value(row, cell);
      ctx.fillStyle = color;
      ctx.fillText(text, f.x(i), rowY(r));
    });
  }
  // Row names sit on top, at the left edge.
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, f.plotHeight + dpr, 30 * dpr, f.stripHeight - dpr);
  ctx.fillStyle = theme.axisText;
  ctx.textAlign = 'left';
  rows.forEach((row, r) => ctx.fillText(row, 5 * dpr, rowY(r)));
  ctx.restore();
}
