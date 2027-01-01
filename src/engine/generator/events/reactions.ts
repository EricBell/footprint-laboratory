/**
 * How price behaves at a support or resistance zone. `a` is the way it was
 * going when it got there: 1 up into resistance, -1 down into support. `near`
 * is the edge it reaches first and `far` the other one.
 */
import type { Tick } from '../../price';
import type { Rng } from '../../rng';
import { Path, band, lean, type Flow } from './scripts';
import type { IcebergEnding, ReactionOutcome, ScriptIceberg, Second } from './types';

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
  /** Set when a resting order waits in the zone: how it ends if the zone breaks. */
  iceberg?: Exclude<IcebergEnding, 'resting'>;
}

type ReactionScript = (context: ReactionContext, path: Path) => void;

/** Nothing trades further than `edge`. */
const limit = (edge: Tick, a: 1 | -1): Partial<Flow> => (a === 1 ? { max: edge } : { min: edge });

/** A short stay where price turns, so the extreme isn't one thin print. */
function settle(path: Path, rng: Rng, a: 1 | -1): void {
  const [low, high] = band(path.price, path.price + a * 2);
  path.hold(low, high, rng.int(10, 20), { volume: 0.9, ask: 0.5 });
}

/** Anywhere from the near edge to the far one. */
const inside = ({ rng, a, near, far }: ReactionContext) =>
  near + a * rng.int(0, Math.abs(far - near));

/**
 * The opening against a resting order, at `price` inside the zone. It is the
 * same however the reaction ends, so it gives nothing away.
 */
function meet({ rng, a }: ReactionContext, path: Path, price: Tick): void {
  path.move(price, rng.int(15, 35), { volume: 0.9, ask: lean(a, 0.62), ...limit(price, a) });
  const [low, high] = band(price, price - a * 3);
  path.hold(low, high, rng.int(40, 80), {
    volume: 1.5,
    ask: lean(a, 0.72),
    level: { price, factor: 1.8 },
    min: low,
    max: high,
  });
}

/** Aggressors press into the zone, get nowhere, and price turns away. */
const hold: ReactionScript = (context, path) => {
  const { rng, a, near } = context;
  const deep = inside(context);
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

/** Leaving the resting order behind after `meet`: turned away, poked past or broken. */
const AFTER: Record<ReactionOutcome, (context: ReactionContext, path: Path, price: Tick) => void> =
  {
    hold: ({ rng, a, near }, path, price) => {
      path.move(near - a * rng.int(...AWAY_TICKS), rng.int(60, 120), {
        volume: 0.9,
        ask: lean(a, 0.36),
        ...limit(price, a),
      });
      settle(path, rng, a);
    },
    false_break: ({ rng, a, near, far }, path) => {
      const end = far + a * rng.int(...FALSE_BREAK_TICKS);
      const capped = limit(end, a);
      path.move(end, rng.int(12, 30), { volume: 1.1, ask: lean(a, 0.62), ...capped });
      path.move(near - a * rng.int(...AWAY_TICKS), rng.int(60, 120), {
        volume: 1.3,
        ask: lean(a, 0.3),
        ...capped,
      });
      settle(path, rng, a);
    },
    breakout: ({ rng, a, far }, path) => {
      const out = far + a * rng.int(...AWAY_TICKS);
      path.move(out, rng.int(45, 100), { volume: 1.7, ask: lean(a, 0.76) });
      const [back, front] = band(out, out - a * 8);
      path.hold(back, front, rng.int(60, 120), { volume: 0.8, ask: lean(a, 0.55) });
    },
  };

/** The seconds of one reaction, and its resting order if it has one. */
export function reactionScript(
  outcome: ReactionOutcome,
  context: ReactionContext,
): { seconds: Second[]; iceberg?: ScriptIceberg } {
  const path = new Path(context.from, context.rng);
  let iceberg: ScriptIceberg | undefined;
  if (context.iceberg) {
    const price = inside(context);
    meet(context, path, price);
    const held = outcome === 'hold';
    const last = path.seconds.length - 1;
    AFTER[outcome](context, path, price);
    iceberg = {
      side: context.a === 1 ? 'sell' : 'buy',
      price,
      ending: held ? 'resting' : context.iceberg,
      start: 0,
      last: held ? path.seconds.length - 1 : last,
    };
  } else {
    SCRIPTS[outcome](context, path);
  }
  const loudness = context.rng.range(...LOUDNESS);
  const seconds = path.seconds.map((s) => ({ ...s, volume: s.volume * loudness }));
  return { seconds, iceberg };
}
