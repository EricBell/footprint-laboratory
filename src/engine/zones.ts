/**
 * Support and resistance zones (HANDOFF §6.3), from 3-minute candles. The chart
 * draws them and the generator reacts to them, so there is one copy, here.
 *
 * A resistance zone runs from its touch line, where the most upper wicks reach,
 * down to where those candles' bodies top out. Support mirrors it. Either kind
 * acts as support or resistance depending on which side price is.
 */
import type { Tick } from './price';

/** The candles zones are built from, whatever the chart shows. */
export const ZONE_BAR_SECONDS = 180;
/** Zones shown on each side of the last price. */
export const ZONES_PER_SIDE = 3;

export interface ZoneBar {
  open: Tick;
  high: Tick;
  low: Tick;
  close: Tick;
}

export interface ZoneSettings {
  /** Wicks within this many ticks of the touch line touch it. */
  tolerance: number;
  /** A shorter wick isn't a rejection, so it is no touch. */
  wickMin: number;
  widthMin: number;
  widthMax: number;
  /** Touches a zone needs. */
  minHits: number;
}

export interface Zone {
  low: Tick;
  high: Tick;
  /** The touch line: the top or the bottom of the zone. */
  line: Tick;
  /** Candles whose wicks touched it. */
  hits: number;
}

export interface ShownZone extends Zone {
  side: 'sup' | 'res';
}

interface Wick {
  /** The wick's far end. */
  tip: Tick;
  /** The body edge it starts from. */
  body: Tick;
}

const median = (values: number[]) => {
  const sorted = values.sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2
    ? (sorted[mid] as number)
    : Math.round(((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2);
};

/** Zones from one end of the candles: `d` 1 for upper wicks, -1 for lower. */
function fromWicks(wicks: readonly Wick[], d: 1 | -1, s: ZoneSettings): Zone[] {
  let left = [...wicks].sort((a, b) => a.tip - b.tip);
  const zones: Zone[] = [];
  for (;;) {
    // The densest window of wick ends, `tolerance` either side of its middle.
    let best = { from: 0, to: 0 };
    let from = 0;
    let to = 0;
    for (const { tip } of left) {
      while ((left[from] as Wick).tip < tip - s.tolerance) from++;
      while (to < left.length && (left[to] as Wick).tip <= tip + s.tolerance) to++;
      if (to - from > best.to - best.from) best = { from, to };
    }
    const members = left.slice(best.from, best.to);
    if (members.length < s.minHits) return zones;

    // The touch line is the price most of them reach; a tie goes to the further one.
    const counts = new Map<Tick, number>();
    for (const { tip } of members) counts.set(tip, (counts.get(tip) ?? 0) + 1);
    let line = (members[0] as Wick).tip;
    for (const [tip, n] of counts) {
      const most = counts.get(line) as number;
      if (n > most || (n === most && (tip - line) * d > 0)) line = tip;
    }
    const body = median(members.map((w) => w.body));
    const width = Math.min(s.widthMax, Math.max(s.widthMin, (line - body) * d));
    zones.push({
      low: d === 1 ? line - width : line,
      high: d === 1 ? line : line + width,
      line,
      hits: members.length,
    });
    left = [...left.slice(0, best.from), ...left.slice(best.to)];
  }
}

/**
 * Overlapping zones become one: the one with most touches keeps its edges and
 * takes the others' touches, so a zone never widens.
 */
function merge(zones: readonly Zone[]): Zone[] {
  const merged: Zone[] = [];
  const strongest = [...zones].sort((a, b) => b.hits - a.hits || a.line - b.line);
  for (const zone of strongest) {
    const into = merged.find((m) => zone.low <= m.high && zone.high >= m.low);
    if (into) into.hits += zone.hits;
    else merged.push({ ...zone });
  }
  return merged.sort((a, b) => a.low - b.low);
}

/** Every zone in `bars`, ascending and not overlapping. */
export function findZones(bars: readonly ZoneBar[], settings: ZoneSettings): Zone[] {
  const upper: Wick[] = [];
  const lower: Wick[] = [];
  for (const { open, high, low, close } of bars) {
    const top = Math.max(open, close);
    const bottom = Math.min(open, close);
    if (high - top >= settings.wickMin) upper.push({ tip: high, body: top });
    if (bottom - low >= settings.wickMin) lower.push({ tip: low, body: bottom });
  }
  return merge([...fromWicks(upper, 1, settings), ...fromWicks(lower, -1, settings)]);
}

/**
 * The nearest zones around `last`, ascending: support where the middle of the
 * zone is at or below it, resistance above. `zones` must be ascending.
 */
export function nearestZones(zones: readonly Zone[], last: Tick): ShownZone[] {
  const isSupport = (z: Zone) => (z.low + z.high) / 2 <= last;
  return [
    ...zones
      .filter(isSupport)
      .slice(-ZONES_PER_SIDE)
      .map((z) => ({ ...z, side: 'sup' as const })),
    ...zones
      .filter((z) => !isSupport(z))
      .slice(0, ZONES_PER_SIDE)
      .map((z) => ({ ...z, side: 'res' as const })),
  ];
}
