/**
 * What a day does (HANDOFF §5.1 step 1): a run of regimes that gives it its
 * shape, and a schedule of market events on top.
 */
import type { Rng } from '../rng';
import { RTH_SECONDS } from '../time';
import { EVENT_TYPES, type EventType } from './events';

export const REGIMES = ['up', 'down', 'range', 'reversal'] as const;
export type RegimeKind = (typeof REGIMES)[number];

export interface Regime {
  kind: RegimeKind;
  startSec: number;
  endSec: number;
  /** How far the anchor line moves over it, in ticks. */
  move: number;
}

const REGIME_MINUTES = [30, 90] as const;
/** Share of the daily move that the anchor line travels (standard deviation). */
const TREND_SHARE = 0.7;

/** Regimes covering the whole session, back to back. */
export function regimes(dayMove: number, rng: Rng): Regime[] {
  const out: Regime[] = [];
  let startSec = 0;
  let lastSign = rng.chance(0.5) ? 1 : -1;
  while (startSec < RTH_SECONDS) {
    let endSec = startSec + rng.int(...REGIME_MINUTES) * 60;
    // No stub at the end of the day.
    if (RTH_SECONDS - endSec < REGIME_MINUTES[0] * 60) endSec = RTH_SECONDS;
    const kind = rng.pick(REGIMES);
    const size = dayMove * TREND_SHARE * Math.sqrt((endSec - startSec) / RTH_SECONDS);
    const draw = rng.normal();
    let move = 0.25 * draw * size;
    if (kind !== 'range') {
      const sign = kind === 'up' ? 1 : kind === 'down' ? -1 : -lastSign;
      move = sign * Math.abs(draw) * 1.2 * size;
      lastSign = sign;
    }
    out.push({ kind, startSec, endSec, move });
    startSec = endSec;
  }
  return out;
}

export const EVENTS_PER_DAY = [6, 12] as const;
/** Events keep this far apart, end to start. */
export const EVENT_GAP_SECONDS = 10 * 60;
/** None starts before 09:40 or runs past 15:50. */
export const FIRST_EVENT_SEC = 10 * 60;
export const LAST_EVENT_SEC = RTH_SECONDS - 10 * 60;

/** A day's event types, about evenly mixed. */
export function eventTypes(rng: Rng): EventType[] {
  const count = rng.int(...EVENTS_PER_DAY);
  // Deal the types in turn from a random one, so none is left out.
  const first = rng.int(0, EVENT_TYPES.length - 1);
  const deck = Array.from(
    { length: count },
    (_, i) => EVENT_TYPES[(first + i) % EVENT_TYPES.length] as EventType,
  );
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [deck[i], deck[j]] = [deck[j] as EventType, deck[i] as EventType];
  }
  return deck;
}

/** A start second for events of these lengths, in order, spread over the day. */
export function eventStarts(lengths: readonly number[], rng: Rng): number[] {
  const used =
    lengths.reduce((a, b) => a + b, 0) + EVENT_GAP_SECONDS * Math.max(0, lengths.length - 1);
  const spare = LAST_EVENT_SEC - FIRST_EVENT_SEC - used;
  if (spare < 0) throw new Error('events do not fit in the day');
  const cuts = lengths.map(() => rng.int(0, spare)).sort((a, b) => a - b);
  let before = FIRST_EVENT_SEC;
  return lengths.map((length, i) => {
    const start = before + (cuts[i] as number);
    before += length + EVENT_GAP_SECONDS;
    return start;
  });
}
