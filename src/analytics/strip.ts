/**
 * The strip under the chart (HANDOFF §6.2): Vol, Δ, Δ%, CVD, Max and Min.
 */
import type { Bar } from './bars';

export interface StripCell {
  day: number;
  volume: number;
  /** Σask − Σbid. */
  delta: number;
  /** delta / volume, as a fraction: -1..1. */
  deltaRatio: number;
  /** Running Σ delta since the day's RTH open. */
  cvd: number;
  /** Largest per-row delta (ask − bid) in the bar (R16). Depends on the tick multiplier. */
  max: number;
  /** Smallest per-row delta in the bar. */
  min: number;
}

/** The strip values of `bar`. `previous` is the cell of the bar before it, if any. */
export function stripCell(bar: Bar, previous?: StripCell): StripCell {
  const delta = bar.askVol - bar.bidVol;
  let max = -Infinity;
  let min = Infinity;
  for (const row of bar.rows) {
    if (row.bidVol + row.askVol === 0) continue; // untraded levels don't count
    max = Math.max(max, row.askVol - row.bidVol);
    min = Math.min(min, row.askVol - row.bidVol);
  }
  return {
    day: bar.day,
    volume: bar.volume,
    delta,
    deltaRatio: delta / bar.volume,
    cvd: (previous?.day === bar.day ? previous.cvd : 0) + delta,
    max,
    min,
  };
}

/** One cell per bar. `bars` must be oldest first and start at a day's first bar. */
export function buildStrip(bars: readonly Bar[]): StripCell[] {
  const cells: StripCell[] = [];
  for (const bar of bars) cells.push(stripCell(bar, cells.at(-1)));
  return cells;
}
