/**
 * Footprint marks (HANDOFF §6.2): POC, diagonal imbalances, big clusters,
 * unfinished auctions, exhaustion prints and stacked imbalance zones.
 *
 * Pure functions of a bar and the settings, so a forming bar is simply marked
 * again every second.
 */
import type { Tick } from '../engine';
import type { Bar, BarRow } from './bars';
import type { FootprintSettings } from './settings';

/** A row at the high or low is exhausted below this share of the next row in. */
export const EXHAUSTION_SHARE = 0.25;

export interface RowMarks {
  /** The ask is at least `ratio` × the bid one row below (green). */
  buyImbalance: boolean;
  /** The bid is at least `ratio` × the ask one row above (red). */
  sellImbalance: boolean;
  bigCluster: boolean;
}

export interface FootprintMarks {
  /** Index into `bar.rows` of the row with the most volume (gold box). */
  poc: number;
  /** One entry per `bar.rows` entry. */
  rows: RowMarks[];
  unfinishedHigh: boolean;
  unfinishedLow: boolean;
  exhaustionHigh: boolean;
  exhaustionLow: boolean;
}

export function footprintMarks(bar: Bar, settings: FootprintSettings): FootprintMarks {
  const { rows } = bar;
  const { imbalanceRatio, minImbalanceVol, bigClusterVol } = settings;
  const imbalanced = (side: number, opposite: number) =>
    side > 0 && side >= minImbalanceVol && side >= imbalanceRatio * opposite;

  const marks = rows.map((row, i): RowMarks => {
    const below = rows[i - 1];
    const above = rows[i + 1];
    // The end rows of a bar have no diagonal neighbor on one side: no imbalance there.
    return {
      buyImbalance: below !== undefined && imbalanced(row.askVol, below.bidVol),
      sellImbalance: above !== undefined && imbalanced(row.bidVol, above.askVol),
      bigCluster: bigClusterVol > 0 && row.bidVol + row.askVol >= bigClusterVol,
    };
  });

  const high = rows.at(-1) as BarRow;
  const low = rows[0] as BarRow;
  // A one-row bar gets no UA tag (Figure 7 at 0:01).
  const unfinished = (row: BarRow) =>
    settings.unfinishedAuctions && rows.length > 1 && row.bidVol > 0 && row.askVol > 0;
  const exhausted = (row: BarRow, inner: BarRow | undefined) =>
    settings.exhaustionPrints &&
    inner !== undefined &&
    row.bidVol + row.askVol < EXHAUSTION_SHARE * (inner.bidVol + inner.askVol);

  return {
    poc: pointOfControl(bar),
    rows: marks,
    unfinishedHigh: unfinished(high),
    unfinishedLow: unfinished(low),
    exhaustionHigh: exhausted(high, rows.at(-2)),
    exhaustionLow: exhausted(low, rows[1]),
  };
}

/** Ticks between rows (the tick multiplier). A one-row bar has no step: 1. */
function rowStep(bar: Bar): number {
  return bar.rows.length > 1 ? (bar.rows[1] as BarRow).price - (bar.rows[0] as BarRow).price : 1;
}

/** Highest bid+ask. Ties go to the row nearest the close, then to the lower row. */
function pointOfControl(bar: Bar): number {
  const step = rowStep(bar);
  const fromClose = (row: BarRow) =>
    Math.max(0, row.price - bar.close, bar.close - (row.price + step - 1));
  let poc = 0;
  for (let i = 1; i < bar.rows.length; i++) {
    const row = bar.rows[i] as BarRow;
    const best = bar.rows[poc] as BarRow;
    const more = row.bidVol + row.askVol - (best.bidVol + best.askVol);
    if (more > 0 || (more === 0 && fromClose(row) < fromClose(best))) poc = i;
  }
  return poc;
}

export interface StackedZone {
  side: 'buy' | 'sell';
  /** The bar that made the zone. */
  day: number;
  startSec: number;
  /** Lowest tick of the zone. */
  low: Tick;
  /** Highest tick of the zone. */
  high: Tick;
  /** The later bar that traded through the far edge, or null while the zone is open. */
  end: { day: number; startSec: number } | null;
}

/**
 * Stacked imbalance zones over `bars` (oldest first, the forming bar last).
 * `marks[i]` belongs to `bars[i]`. A buy zone ends when a later bar trades
 * below its low, a sell zone when a later bar trades above its high.
 */
export function stackedZones(
  bars: readonly Bar[],
  marks: readonly FootprintMarks[],
  settings: FootprintSettings,
): StackedZone[] {
  if (!settings.stackedZones) return [];
  const zones: StackedZone[] = [];
  let open: StackedZone[] = [];
  bars.forEach((bar, b) => {
    open = open.filter((zone) => {
      const crossed = zone.side === 'buy' ? bar.low < zone.low : bar.high > zone.high;
      if (crossed) zone.end = { day: bar.day, startSec: bar.startSec };
      return !crossed;
    });
    const rowMarks = (marks[b] as FootprintMarks).rows;
    for (const side of ['buy', 'sell'] as const) {
      const flag = side === 'buy' ? 'buyImbalance' : 'sellImbalance';
      let first = 0;
      // One step past the last row, to close a run that reaches the top.
      for (let i = 0; i <= rowMarks.length; i++) {
        if (rowMarks[i]?.[flag]) continue;
        if (i > first && i - first >= settings.minStackedLevels) {
          const zone: StackedZone = {
            side,
            day: bar.day,
            startSec: bar.startSec,
            low: (bar.rows[first] as BarRow).price,
            high: (bar.rows[i - 1] as BarRow).price + rowStep(bar) - 1,
            end: null,
          };
          zones.push(zone);
          open.push(zone);
        }
        first = i + 1;
      }
    }
  });
  return zones;
}
