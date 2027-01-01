/** NL3 order-flow markers (Figure 2): ▼ sell, ▲ buy, ◆ iceberg, a gray cross. */
import type { Bubble, BubbleKind, MarkerLayout } from '../../analytics';
import { placeBubbles, type BubbleRect } from '../bubbles';
import { priceToY } from '../scales';
import { theme } from '../theme';
import type { Frame } from './frame';

const STYLE: Record<BubbleKind, { color: string; fill: string }> = {
  instSell: { color: theme.down, fill: theme.volumeDown },
  instBuy: { color: theme.up, fill: theme.volumeUp },
  iceberg: { color: theme.iceberg, fill: theme.icebergFill },
  cross: { color: theme.cross, fill: theme.cell },
};

const label = ({ kind, count }: Bubble) =>
  ({ instSell: `▼ ${count}`, instBuy: `▲ ${count}`, iceberg: `◆ ×${count}`, cross: '✕' })[kind];

/** Draws the markers and returns where they went, for clicks. */
export function drawBubbles(f: Frame, layout: MarkerLayout, selected: string | null): BubbleRect[] {
  const { ctx, dpr } = f;
  ctx.save();
  ctx.font = `bold ${11 * dpr}px ${theme.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const rects = placeBubbles(f.data, layout, {
    from: f.from,
    to: f.to,
    barWidth: f.barWidth,
    x: (i) => f.x(i),
    y: (price) => priceToY(f.scale, price),
    width: (bubble) => Math.round(ctx.measureText(label(bubble)).width + 14 * dpr),
    height: Math.round(18 * dpr),
    gap: Math.round(2 * dpr),
  });
  for (const r of rects) {
    const { color, fill } = STYLE[r.bubble.kind];
    const middle = r.y + r.height / 2;
    // A marker pushed away from its price points back to it.
    if (layout !== 'stacked' && Math.abs(middle - r.anchorY) > r.height / 2) {
      ctx.strokeStyle = color;
      ctx.lineWidth = dpr;
      ctx.setLineDash([2 * dpr, 2 * dpr]);
      ctx.beginPath();
      ctx.moveTo(r.anchorX, r.anchorY);
      ctx.lineTo(r.x, middle);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(r.anchorX, r.anchorY, 2 * dpr, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.width, r.height, r.height / 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = (r.bubble.key === selected ? 2.5 : 1) * dpr;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(label(r.bubble), r.x + r.width / 2, middle);
  }
  ctx.restore();
  return rects;
}
