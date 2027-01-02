/**
 * Which moments of a session to ask about (HANDOFF §11). A drill stops on the
 * last second of an event's signature; a decoy stops in a quiet stretch.
 * Nothing here changes the market: it only reads the session.
 */
import {
  substream,
  type EventType,
  type MarketEvent,
  type SessionData,
  type Tick,
} from '../engine';

export type Answer = EventType | 'nothing';

export const ANSWERS: readonly Answer[] = [
  'absorption',
  'exhaustion',
  'iceberg_defense',
  'breakout',
  'nothing',
];

export const ANSWER_NAMES: Record<Answer, string> = {
  absorption: 'Absorption',
  exhaustion: 'Exhaustion',
  iceberg_defense: 'Iceberg defense',
  breakout: 'Breakout',
  nothing: 'Nothing notable',
};

export interface Drill {
  /** Today's second the clock stops on. */
  sec: number;
  /** The first second of what is asked about. */
  fromSec: number;
  price: Tick;
  answer: Answer;
  /** Over `fromSec..sec`. */
  facts: Record<string, number>;
  /** The resting order's side, for an iceberg. */
  side?: 'buy' | 'sell';
  /** The way price goes afterwards; not set for a decoy. Never shown. */
  direction?: 'up' | 'down';
}

/** Market seconds between scheduled drills, at least. */
export const MIN_GAP_SEC = 600;
export const MAX_DRILLS = 8;
/** With 6 events and 2 decoys, 1 in 4 is a decoy. */
const MAX_EVENT_DRILLS = 6;
const PRACTICE_DECOY_CHANCE = 0.25;
/** How much of a quiet stretch a decoy asks about. */
const DECOY_SEC = 180;
const DECOY_RANGE = [900, 22_200] as const;
const DECOY_TRIES = 500;

/** A whole number in `min..max`, both included. */
type Pick = (min: number, max: number) => number;

/** What there is to say about one logged event. */
export function eventDrill(session: SessionData, event: MarketEvent): Drill {
  const side = session.icebergs.find((i) => i.eventId === event.id)?.side;
  return {
    sec: event.revealSec,
    fromSec: event.startSec,
    price: event.price,
    answer: event.type,
    facts: event.facts,
    direction: event.direction,
    ...(side ? { side } : {}),
  };
}

const eventDrills = (session: SessionData) =>
  session.events.filter((e) => e.drillable).map((e) => eventDrill(session, e));

/** True if no event, level reaction or resting order touches these seconds of today. */
export function isQuiet(session: SessionData, fromSec: number, toSec: number): boolean {
  const clear = (start: number, end: number) => end < fromSec || start > toSec;
  return (
    session.events.every((e) => e.day !== 0 || clear(e.startSec, e.endSec)) &&
    session.reactions.every((r) => r.day !== 0 || clear(r.startSec, r.endSec))
  );
}

/** A "nothing notable" drill, or null if no quiet stretch is found. */
function decoy(session: SessionData, pick: Pick, taken: readonly Drill[]): Drill | null {
  const { tape } = session;
  const index = tape.secIndex.get(0) as Uint32Array;
  for (let attempt = 0; attempt < DECOY_TRIES; attempt++) {
    const sec = pick(...DECOY_RANGE);
    const fromSec = sec - DECOY_SEC + 1;
    if (taken.some((d) => Math.abs(d.sec - sec) < MIN_GAP_SEC)) continue;
    if (!isQuiet(session, fromSec, sec)) continue;

    let bidVolume = 0;
    let askVolume = 0;
    const rows = new Map<Tick, number>();
    for (let i = index[fromSec] as number; i < (index[sec + 1] as number); i++) {
      const bid = tape.bidVol[i] as number;
      const ask = tape.askVol[i] as number;
      const price = tape.price[i] as number;
      bidVolume += bid;
      askVolume += ask;
      rows.set(price, (rows.get(price) ?? 0) + bid + ask);
    }
    // The busiest price, as events sit at one too.
    const busiest = [...rows].sort((a, b) => b[1] - a[1])[0];
    if (!busiest) continue;
    return {
      sec,
      fromSec,
      price: busiest[0],
      answer: 'nothing',
      facts: {
        seconds: DECOY_SEC,
        volume: bidVolume + askVolume,
        bidVolume,
        askVolume,
        delta: askVolume - bidVolume,
      },
    };
  }
  return null;
}

/** The scheduled drills of a session, oldest first. The same session gives the same ones. */
export function planDrills(session: SessionData): Drill[] {
  const rng = substream(session.seed, 'drills');
  const pick: Pick = (min, max) => rng.int(min, max);
  const pool = eventDrills(session);
  const chosen: Drill[] = [];
  while (pool.length > 0 && chosen.length < MAX_EVENT_DRILLS) {
    const [drill] = pool.splice(rng.int(0, pool.length - 1), 1) as [Drill];
    if (chosen.every((d) => Math.abs(d.sec - drill.sec) >= MIN_GAP_SEC)) chosen.push(drill);
  }
  const decoys = Math.min(MAX_DRILLS - chosen.length, Math.max(1, Math.round(chosen.length / 3)));
  for (let i = 0; i < decoys; i++) {
    const quiet = decoy(session, pick, chosen);
    if (quiet) chosen.push(quiet);
  }
  return chosen.sort((a, b) => a.sec - b.sec);
}

/**
 * One moment from a session made for practice. The event type is picked first,
 * so the rarer ones come up as often as the others. `random` is in [0, 1).
 */
export function practiceDrill(session: SessionData, random: () => number): Drill | null {
  const pick: Pick = (min, max) => min + Math.floor(random() * (max - min + 1));
  const events = eventDrills(session);
  if (random() < PRACTICE_DECOY_CHANCE || events.length === 0) {
    const quiet = decoy(session, pick, []);
    if (quiet) return quiet;
  }
  const types = [...new Set(events.map((d) => d.answer))];
  const type = types[pick(0, types.length - 1)];
  const ofType = events.filter((d) => d.answer === type);
  return ofType[pick(0, ofType.length - 1)] ?? null;
}
