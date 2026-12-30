/** Faint bands for stacked imbalance zones, running right until traded through. */
import { priceToY } from '../scales';
import { theme } from '../theme';
import type { PlacedZone } from '../zones';
import type { Frame } from './frame';

const FILL_ALPHA = 0.14;
const EDGE_ALPHA = 0.5;
/** A zone from the forming bar is fainter by this much. */
const FORMING_SHARE = 0.45;

export function drawZones(f: Frame, zones: readonly PlacedZone[]): void {
  const { ctx, dpr } = f;
  const line = Math.max(1, Math.floor(dpr));
  ctx.save();
  for (const zone of zones) {
    // From the left side of its bar to the middle of the one that ended it.
    const left = Math.max(0, Math.round(f.x(zone.from) - f.barWidth / 2));
    const right = Math.min(f.plotWidth, zone.to === null ? f.plotWidth : Math.round(f.x(zone.to)));
    if (right <= left) continue;
    const top = Math.round(priceToY(f.scale, zone.high + 0.5));
    const bottom = Math.round(priceToY(f.scale, zone.low - 0.5));
    const share = zone.forming ? FORMING_SHARE : 1;
    ctx.fillStyle = zone.side === 'buy' ? theme.up : theme.down;
    ctx.globalAlpha = FILL_ALPHA * share;
    ctx.fillRect(left, top, right - left, bottom - top);
    ctx.globalAlpha = EDGE_ALPHA * share;
    ctx.fillRect(left, top, right - left, line);
    ctx.fillRect(left, bottom - line, right - left, line);
  }
  ctx.restore();
}
