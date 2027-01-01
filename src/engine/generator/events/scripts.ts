/**
 * The four events (HANDOFF §5.1). Each is scripted second by second from the
 * price it starts at. `d` is the way price goes afterwards: 1 up, -1 down.
 *
 * Only `+ - * /` and `Math.round` are used on the numbers that reach the tape.
 */
import type { Tick } from '../../price';
import type { Rng } from '../../rng';
import type { SymbolConfig } from '../../symbols/schema';
import type { EventType, IcebergEnding, Script, Second } from './types';

export interface ScriptContext {
  rng: Rng;
  d: 1 | -1;
  /** The price just before the event. */
  from: Tick;
  /** Highest and lowest price of the minutes before it. */
  recentHigh: Tick;
  recentLow: Tick;
  /** How iceberg orders end. */
  iceberg: SymbolConfig['iceberg'];
}

/** How an iceberg ends: `rng` decides, by the configured shares. */
export function icebergEnding(rng: Rng, odds: SymbolConfig['iceberg']): IcebergEnding {
  const roll = rng.int(1, 100);
  if (roll <= odds.heldPct) return 'resting';
  return roll <= odds.heldPct + odds.filledPct ? 'filled' : 'cancelled';
}

export type Flow = Pick<Second, 'volume' | 'ask'> & Partial<Pick<Second, 'min' | 'max' | 'level'>>;

/** Builds a script's seconds, one leg at a time. */
export class Path {
  readonly seconds: Second[] = [];

  constructor(
    public price: Tick,
    private readonly rng: Rng,
  ) {}

  private add(price: Tick, flow: Flow): void {
    const previous = this.price;
    // No wicks unless the leg allows them with its own limits.
    const min = flow.min ?? Math.min(previous, price);
    const max = flow.max ?? Math.max(previous, price);
    this.seconds.push({ ...flow, price, min, max });
    this.price = price;
  }

  /** A straight line to `to` over `length` seconds, a tick of noise on the way. */
  move(to: Tick, length: number, flow: Flow | ((done: number) => Flow)): void {
    const from = this.price;
    for (let i = 1; i <= length; i++) {
      const of = typeof flow === 'function' ? flow(i / length) : flow;
      let price = Math.round(from + ((to - from) * i) / length);
      if (i < length) price += this.rng.int(-1, 1);
      // Never past either end of the leg, so an extreme is reached only once.
      price = Math.min(Math.max(from, to), Math.max(Math.min(from, to), price));
      if (of.min !== undefined) price = Math.max(price, of.min);
      if (of.max !== undefined) price = Math.min(price, of.max);
      this.add(price, of);
    }
  }

  /** Stays between `low` and `high`, drifting from price to price. */
  hold(low: Tick, high: Tick, length: number, flow: Flow): void {
    let target = this.price;
    for (let i = 0; i < length; i++) {
      if (i % 20 === 0) target = this.rng.int(low, high);
      const step = Math.sign(target - this.price) + this.rng.int(-1, 1);
      const price = Math.min(high, Math.max(low, this.price + Math.sign(step)));
      this.add(price, { min: low, max: high, ...flow });
    }
  }
}

/** Share bought by aggressive buyers when `buyers` (1) or sellers (-1) lead. */
export const lean = (side: 1 | -1, share: number) => (side === 1 ? share : 1 - share);

/** `a` and `b` in either order. */
export const band = (a: Tick, b: Tick): [Tick, Tick] => [Math.min(a, b), Math.max(a, b)];

/** Aggressors hit one price hard and it doesn't give; then price turns on them. */
function absorption({ rng, d, from }: ScriptContext): Script {
  const path = new Path(from, rng);
  const level = from - d * rng.int(8, 14);
  path.move(level, rng.int(25, 40), { volume: 1.2, ask: lean(-d as 1 | -1, 0.62) });
  const start = path.seconds.length;
  const [min, max] = band(level, level + d * 2);
  path.hold(min, max, rng.int(60, 120), {
    volume: 3.4,
    ask: lean(-d as 1 | -1, 0.84),
    level: { price: level, factor: 3 },
  });
  const reveal = path.seconds.length - 1;
  path.move(level + d * rng.int(18, 30), rng.int(60, 120), { volume: 1.3, ask: lean(d, 0.66) });
  return { seconds: path.seconds, start, reveal, price: level, direction: d, facts: {} };
}

/** A push to a new extreme that runs out of volume there, then turns back. */
function exhaustion({ rng, d, from, recentHigh, recentLow }: ScriptContext): Script {
  const path = new Path(from, rng);
  const side = -d as 1 | -1;
  // Beyond anything recent, and a push worth seeing.
  const beyond =
    side === 1
      ? Math.max(recentHigh + rng.int(5, 10), from + 15)
      : Math.min(recentLow - rng.int(5, 10), from - 15);
  const before = beyond - side;
  const [min, max] = side === 1 ? [-Infinity, before] : [before, Infinity];
  path.move(before, rng.int(60, 180), (done) => ({
    volume: 2 - 1.6 * done,
    ask: lean(side, 0.66),
    ...(Number.isFinite(min) ? { min } : {}),
    ...(Number.isFinite(max) ? { max } : {}),
  }));
  // One thin print at the extreme.
  path.move(beyond, 1, {
    volume: 0.3,
    ask: lean(side, 0.55),
    min: Math.min(before, beyond),
    max: Math.max(before, beyond),
    level: { price: beyond, factor: 0.05 },
  });
  const reveal = path.seconds.length - 1;
  const clear: Flow = {
    volume: 1.2,
    ask: lean(d, 0.66),
    ...(d === 1 ? { min: before } : { max: before }),
  };
  path.move(before + d, 3, clear);
  path.move(beyond + d * rng.int(18, 30), rng.int(60, 120), clear);
  return { seconds: path.seconds, start: 0, reveal, price: beyond, direction: d, facts: {} };
}

/**
 * A hidden order rests at one price through 3 to 5 tests. Usually the price
 * holds and leaves the other way; sometimes the order is used up or pulled, and
 * price goes through.
 */
function icebergDefense({ rng, d, from, iceberg }: ScriptContext): Script {
  const path = new Path(from, rng);
  const ending = icebergEnding(rng, iceberg);
  const level = from - d * rng.int(8, 12);
  // Nothing trades through the price while the order is there.
  const limit: Partial<Flow> = d === 1 ? { min: level } : { max: level };
  const side = -d as 1 | -1;
  path.move(level, rng.int(25, 40), { volume: 1.1, ask: lean(side, 0.6), ...limit });
  const start = path.seconds.length - 1;
  const tests = rng.int(3, 5);
  for (let test = 0; test < tests; test++) {
    const [low, high] = band(level, level + d);
    path.hold(low, high, rng.int(20, 28), {
      volume: 3.6,
      ask: lean(side, 0.68),
      level: { price: level, factor: 3 },
      ...limit,
    });
    if (test === tests - 1) break;
    const peak = level + d * rng.int(7, 12);
    path.move(peak, rng.int(30, 40), { volume: 0.9, ask: lean(d, 0.6), ...limit });
    path.move(level, rng.int(30, 40), { volume: 0.9, ask: lean(side, 0.6), ...limit });
  }
  const reveal = path.seconds.length - 1;
  const held = ending === 'resting';
  if (held) {
    path.move(level + d * rng.int(20, 30), rng.int(60, 120), {
      volume: 1.3,
      ask: lean(d, 0.66),
      ...limit,
    });
  } else {
    // Gone: price goes through.
    path.move(level - d * rng.int(20, 30), rng.int(60, 120), {
      volume: 1.6,
      ask: lean(side, 0.72),
    });
  }
  return {
    seconds: path.seconds,
    start,
    reveal,
    price: level,
    direction: held ? d : side,
    facts: { tests },
    iceberg: {
      side: d === 1 ? 'buy' : 'sell',
      price: level,
      ending,
      start,
      // Still there while price leaves, if it held.
      last: held ? path.seconds.length - 1 : reveal,
    },
  };
}

/** A tight range, then a fast move out of it that holds. */
function breakout({ rng, d, from }: ScriptContext): Script {
  const path = new Path(from, rng);
  const half = rng.int(6, 10);
  const rangeLow = from - half;
  const rangeHigh = from + half;
  path.hold(rangeLow, rangeHigh, rng.int(300, 600), { volume: 0.7, ask: 0.5 });
  const edge = d === 1 ? rangeHigh : rangeLow;
  const out = edge + d * rng.int(34, 45);
  path.move(out, rng.int(70, 110), { volume: 2.8, ask: lean(d, 0.76) });
  const reveal = path.seconds.length - 1;
  const [low, high] = band(out, out - d * 12);
  path.hold(low, high, rng.int(90, 120), { volume: 1.2, ask: lean(d, 0.54) });
  return {
    seconds: path.seconds,
    start: 0,
    reveal,
    price: edge,
    direction: d,
    facts: { rangeLow, rangeHigh },
  };
}

export const SCRIPTS: Record<EventType, (context: ScriptContext) => Script> = {
  absorption,
  exhaustion,
  iceberg_defense: icebergDefense,
  breakout,
};
