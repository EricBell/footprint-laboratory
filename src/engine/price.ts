/**
 * Tick ⇄ dollar helpers (HANDOFF §1, "Prices").
 *
 * Every price inside the code is an integer number of ticks. Dollars exist only
 * at the edges: reading a symbol's settings and drawing text on screen.
 */

/** An integer price in ticks (SPY: one tick = $0.01). */
export type Tick = number;

/** Number of decimals a tick size needs: 0.01 → 2, 0.05 → 2, 0.25 → 2, 1 → 0. */
export function tickDecimals(tickSize: number): number {
  if (!(tickSize > 0)) throw new RangeError(`tickSize must be > 0, got ${tickSize}`);
  for (let d = 0; d <= 8; d++) {
    const scaled = tickSize * 10 ** d;
    if (Math.abs(scaled - Math.round(scaled)) < 1e-9) return d;
  }
  throw new RangeError(`tickSize ${tickSize} has more than 8 decimals`);
}

/** Dollars → nearest whole tick. */
export function toTicks(dollars: number, tickSize: number): Tick {
  return Math.round(dollars / tickSize);
}

/** Ticks → dollars, rounded to the tick's decimals to drop float noise. */
export function toDollars(ticks: Tick, tickSize: number): number {
  const d = tickDecimals(tickSize);
  return Number((ticks * tickSize).toFixed(d));
}

/** Ticks → display string with the tick's decimals: 73850 → '738.50'. */
export function formatPrice(ticks: Tick, tickSize: number): string {
  return (ticks * tickSize).toFixed(tickDecimals(tickSize));
}

/** True if a dollar amount sits exactly on the tick grid. */
export function isOnTickGrid(dollars: number, tickSize: number): boolean {
  const t = dollars / tickSize;
  return Math.abs(t - Math.round(t)) < 1e-6;
}
