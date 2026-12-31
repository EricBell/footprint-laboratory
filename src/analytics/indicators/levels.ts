/**
 * Support and resistance (HANDOFF §6.3): prices where 1-minute swings have
 * turned 3 or more times.
 */
import type { Tick } from '../../engine';

/** A level needs this many hits. */
export const MIN_HITS = 3;
/** Levels shown on each side of the last price. */
export const LEVELS_PER_SIDE = 3;

export interface LevelBar {
  open: Tick;
  high: Tick;
  low: Tick;
  close: Tick;
  volume: number;
}

/** A high or low that price then moved away from. */
export interface Turn {
  price: Tick;
  /** Volume of the 1-minute bar it happened in. */
  volume: number;
}

export interface Level {
  price: Tick;
  hits: number;
}

export interface ShownLevel extends Level {
  side: 'sup' | 'res';
}

/**
 * Swing turns of 1-minute bars, oldest first. A high or low counts once price
 * has moved `reversal` ticks away from it, so staying at a price is one turn and
 * the latest extreme doesn't count until then. Where price started isn't a turn.
 */
export function swingTurns(bars: readonly LevelBar[], reversal: number): Turn[] {
  const turns: Turn[] = [];
  let high: Turn | null = null;
  let low: Turn | null = null;
  let start: Turn | null = null;
  /** 1 while looking for a high, -1 for a low, 0 before the first move. */
  let looking = 0;
  for (const bar of bars) {
    // A rising bar is taken to have made its low first.
    const path = bar.close >= bar.open ? [bar.low, bar.high] : [bar.high, bar.low];
    for (const price of path) {
      const point = { price, volume: bar.volume };
      start ??= point;
      high ??= point;
      low ??= point;
      if (looking >= 0 && price > high.price) high = point;
      if (looking <= 0 && price < low.price) low = point;
      if (looking >= 0 && high.price - price >= reversal) {
        if (high !== start) turns.push(high);
        looking = -1;
        low = point;
      } else if (looking <= 0 && price - low.price >= reversal) {
        if (low !== start) turns.push(low);
        looking = 1;
        high = point;
      }
    }
  }
  return turns;
}

/**
 * Groups turns within `tolerance` ticks of a group's lowest one. A group of 3 or
 * more is a level, at its volume-weighted price. Ascending.
 */
export function findLevels(turns: readonly Turn[], tolerance: number): Level[] {
  const sorted = [...turns].sort((a, b) => a.price - b.price);
  const levels: Level[] = [];
  let group: Turn[] = [];
  const close = () => {
    if (group.length >= MIN_HITS) {
      const volume = group.reduce((n, t) => n + t.volume, 0);
      const amount = group.reduce((n, t) => n + t.price * t.volume, 0);
      levels.push({ price: Math.round(amount / volume), hits: group.length });
    }
    group = [];
  };
  for (const turn of sorted) {
    if (group[0] && turn.price - group[0].price > tolerance) close();
    group.push(turn);
  }
  close();
  return levels;
}

/**
 * The nearest levels around `last`, ascending: support at or below it,
 * resistance above. `levels` must be ascending.
 */
export function nearestLevels(levels: readonly Level[], last: Tick): ShownLevel[] {
  const below = levels.filter((l) => l.price <= last).slice(-LEVELS_PER_SIDE);
  const above = levels.filter((l) => l.price > last).slice(0, LEVELS_PER_SIDE);
  return [
    ...below.map((l) => ({ ...l, side: 'sup' as const })),
    ...above.map((l) => ({ ...l, side: 'res' as const })),
  ];
}
