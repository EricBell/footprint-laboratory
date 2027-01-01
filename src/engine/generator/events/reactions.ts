/**
 * How price behaves at a support or resistance zone. `a` is the way it was
 * going when it got there: 1 up into resistance, -1 down into support. `near`
 * is the edge it reaches first and `far` the other one.
 */
import type { Tick } from '../../price';
import type { Rng } from '../../rng';
import { Path, band, lean, type Flow } from './scripts';
import type { ReactionOutcome, Second } from './types';

/** No reaction script is longer, so room for one can be checked before choosing it. */
export const MAX_REACTION_SECONDS = 360;
/** How far past the zone a false break goes, in ticks. */
export const FALSE_BREAK_TICKS = [3, 10] as const;
/** How far from the zone price ends up: beyond it, or turned back from it. */
const AWAY_TICKS = [22, 32] as const;
/** Each reaction is this much quieter or busier than the usual one. */
const LOUDNESS = [0.8, 1.25] as const;
/** Chance a held zone is probed a second time before price leaves. */
const RETEST_CHANCE = 0.35;

export interface ReactionContext {
  rng: Rng;
  a: 1 | -1;
  /** The price just before the reaction. */
  from: Tick;
  near: Tick;
  far: Tick;
}

type ReactionScript = (context: ReactionContext, path: Path) => void;

/** Nothing trades further than `edge`. */
const limit = (edge: Tick, a: 1 | -1): Partial<Flow> => (a === 1 ? { max: edge } : { min: edge });

/** A short stay where price turns, so the extreme isn't one thin print. */
function settle(path: Path, rng: Rng, a: 1 | -1): void {
  const [low, high] = band(path.price, path.price + a * 2);
  path.hold(low, high, rng.int(10, 20), { volume: 0.9, ask: 0.5 });
}

/** Aggressors press into the zone, get nowhere, and price turns away. */
const hold: ReactionScript = ({ rng, a, near, far }, path) => {
  // Anywhere from the near edge to the far one.
  const deep = near + a * rng.int(0, Math.abs(far - near));
  const press = (volume: number) => {
    path.move(deep, rng.int(15, 35), { volume: 0.9, ask: lean(a, 0.62), ...limit(deep, a) });
    const [low, high] = band(deep, deep - a * 3);
    path.hold(low, high, rng.int(25, 60), {
      volume,
      ask: lean(a, 0.72),
      level: { price: deep, factor: 1.8 },
      min: low,
      max: high,
    });
  };
  press(1.5);
  if (rng.chance(RETEST_CHANCE)) {
    path.move(deep - a * rng.int(7, 12), rng.int(15, 30), { volume: 0.8, ask: lean(a, 0.4) });
    press(1.1);
  }
  path.move(near - a * rng.int(...AWAY_TICKS), rng.int(60, 120), {
    volume: 0.9,
    ask: lean(a, 0.36),
    ...limit(deep, a),
  });
  settle(path, rng, a);
};

/** A poke through the zone that fails to follow, then back and away. */
const falseBreak: ReactionScript = ({ rng, a, near, far }, path) => {
  const end = far + a * rng.int(...FALSE_BREAK_TICKS);
  const capped = limit(end, a);
  path.move(far, rng.int(20, 40), { volume: 0.8, ask: lean(a, 0.6), ...limit(far, a) });
  path.move(end, rng.int(12, 30), { volume: 1.1, ask: lean(a, 0.62), ...capped });
  const [low, high] = band(end, end - a * 2);
  path.hold(low, high, rng.int(10, 30), { volume: 0.9, ask: lean(a, 0.68), ...capped });
  path.move(near - a * rng.int(...AWAY_TICKS), rng.int(60, 120), {
    volume: 1.3,
    ask: lean(a, 0.3),
    ...capped,
  });
  settle(path, rng, a);
};

/** Through the zone on heavy one-sided volume, and it stays through. */
const breakout: ReactionScript = ({ rng, a, near, far }, path) => {
  path.move(near - a * 2, rng.int(20, 40), { volume: 0.8, ask: lean(a, 0.6) });
  const [low, high] = band(near - a * 3, near);
  path.hold(low, high, rng.int(10, 30), { volume: 1, ask: 0.5 });
  const out = far + a * rng.int(...AWAY_TICKS);
  path.move(out, rng.int(45, 100), { volume: 1.7, ask: lean(a, 0.76) });
  const [back, front] = band(out, out - a * 8);
  path.hold(back, front, rng.int(60, 120), { volume: 0.8, ask: lean(a, 0.55) });
};

const SCRIPTS: Record<ReactionOutcome, ReactionScript> = {
  hold,
  false_break: falseBreak,
  breakout,
};

/** The seconds of one reaction. */
export function reactionScript(outcome: ReactionOutcome, context: ReactionContext): Second[] {
  const path = new Path(context.from, context.rng);
  SCRIPTS[outcome](context, path);
  const loudness = context.rng.range(...LOUDNESS);
  return path.seconds.map((second) => ({ ...second, volume: second.volume * loudness }));
}
