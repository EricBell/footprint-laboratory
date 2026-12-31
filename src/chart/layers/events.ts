/**
 * The answer key drawn over the chart, for tuning the events by eye (`?debug`).
 * The trainee never sees it.
 */
import { priceToY } from '../scales';
import { theme } from '../theme';
import type { Frame } from './frame';

const NAMES = {
  absorption: 'ABSORB',
  exhaustion: 'EXHAUST',
  iceberg_defense: 'ICEBERG',
  breakout: 'BREAKOUT',
} as const;

export function drawEvents(f: Frame): void {
  const { ctx, dpr } = f;
  ctx.save();
  ctx.font = `bold ${10 * dpr}px ${theme.font}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  f.data.events.forEach((event, n) => {
    if (event.to < f.from || event.from >= f.to) return;
    const left = f.x(event.from) - f.barWidth / 2;
    const signature = f.x(event.signatureEnd) + f.barWidth / 2;
    const right = f.x(event.to) + f.barWidth / 2;
    // The signature darker than the follow-through.
    ctx.fillStyle = theme.debug;
    ctx.globalAlpha = 0.13;
    ctx.fillRect(left, 0, signature - left, f.plotHeight);
    ctx.globalAlpha = 0.06;
    ctx.fillRect(signature, 0, right - signature, f.plotHeight);
    ctx.globalAlpha = 0.9;
    ctx.fillRect(left, Math.round(priceToY(f.scale, event.price)), signature - left, dpr);
    const arrow = event.direction === 'up' ? '▲' : '▼';
    // Staggered, so neighbors don't write over each other.
    const y = f.plotHeight - (12 + 14 * (n % 2)) * dpr;
    ctx.fillText(`${NAMES[event.type]} ${arrow}`, left + 3 * dpr, y);
  });
  ctx.restore();
}
