/**
 * How price behaves at a support or resistance level. `a` is the way it was
 * going when it got there: 1 up into resistance, -1 down into support.
 */
import type { Tick } from '../../price';
import type { Rng } from '../../rng';
import { Path, band, lean, type Flow } from './scripts';
import type { ReactionOutcome, Second } from './types';

/** No reaction script is longer, so room for one can be checked before choosing it. */
export const MAX_REACTION_SECONDS = 250;
/** How far past the level a false break goes, in ticks. */
export const FALSE_BREAK_TICKS = [3, 10] as const;
/** How far from the level price ends up: beyond it, or turned back from it. */
const AWAY_TICKS = [22, 32] as const;

export interface ReactionContext {
  rng: Rng;
  a: 1 | -1;
  /** The price just before the reaction. */
  from: Tick;
  level: Tick;
}

type ReactionScript = (context: ReactionContext) => Second[];

/** A short stay where price turns, so the extreme isn't one thin print. */
function settle(path: Path, rng: Rng, a: 1 | -1): void {
  const [low, high] = band(path.price, path.price + a * 2);
  path.hold(low, high, rng.int(10, 20), { volume: 0.9, ask: 0.5 });
}

/** Nothing trades further through the level than `ticks`. */
const limit = (level: Tick, a: 1 | -1, ticks: number): Partial<Flow> =>
  a === 1 ? { max: level + ticks } : { min: level - ticks };

/** Aggressors press into the level, get nowhere, and price turns away. */
const hold: ReactionScript = ({ rng, a, from, level }) => {
  const path = new Path(from, rng);
  path.move(level, rng.int(20, 40), { volume: 0.8, ask: lean(a, 0.6), ...limit(level, a, 0) });
  const [low, high] = band(level, level - a * 3);
  path.hold(low, high, rng.int(40, 80), {
    volume: 1.5,
    ask: lean(a, 0.72),
    level: { price: level, factor: 1.8 },
    min: low,
    max: high,
  });
  path.move(level - a * rng.int(...AWAY_TICKS), rng.int(60, 120), {
    volume: 0.9,
    ask: lean(a, 0.36),
    ...limit(level, a, 0),
  });
  settle(path, rng, a);
  return path.seconds;
};

/** A poke through that fails to follow, then back and away. */
const falseBreak: ReactionScript = ({ rng, a, from, level }) => {
  const path = new Path(from, rng);
  const poke = rng.int(...FALSE_BREAK_TICKS);
  const far = level + a * poke;
  const capped = limit(level, a, poke);
  path.move(level, rng.int(20, 35), { volume: 0.8, ask: lean(a, 0.6), ...limit(level, a, 1) });
  path.move(far, rng.int(15, 30), { volume: 1.1, ask: lean(a, 0.62), ...capped });
  const [low, high] = band(far, far - a * 2);
  path.hold(low, high, rng.int(15, 30), { volume: 0.9, ask: lean(a, 0.68), ...capped });
  path.move(level - a * rng.int(...AWAY_TICKS), rng.int(60, 120), {
    volume: 1.3,
    ask: lean(a, 0.3),
    ...capped,
  });
  settle(path, rng, a);
  return path.seconds;
};

/** Through the level on heavy one-sided volume, and it stays through. */
const breakout: ReactionScript = ({ rng, a, from, level }) => {
  const path = new Path(from, rng);
  path.move(level - a * 2, rng.int(20, 40), { volume: 0.8, ask: lean(a, 0.6) });
  const [low, high] = band(level - a * 3, level);
  path.hold(low, high, rng.int(15, 30), { volume: 1, ask: 0.5 });
  const out = level + a * rng.int(...AWAY_TICKS);
  path.move(out, rng.int(50, 90), { volume: 1.7, ask: lean(a, 0.76) });
  const [back, front] = band(out, out - a * 8);
  path.hold(back, front, rng.int(40, 70), { volume: 0.8, ask: lean(a, 0.55) });
  return path.seconds;
};

export const REACTIONS: Record<ReactionOutcome, ReactionScript> = {
  hold,
  false_break: falseBreak,
  breakout,
};
