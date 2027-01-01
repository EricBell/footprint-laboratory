/**
 * The per-second price process (HANDOFF §5.1 step 2).
 *
 * An "anchor" line follows the day's regimes and gives it its shape. The price
 * is a random walk pulled toward that anchor, with volatility following the
 * intraday volume curve. While an event is active its script sets the price
 * instead, and the anchor is shifted to carry on from where the event left off.
 * Reaching a support or resistance zone starts a script the same way.
 *
 * The price is made on demand, so that the zones it reacts to come only from
 * what has already traded.
 *
 * Only `+ - * /` and `Math.sqrt` are used, so every browser gets the same path
 * (see rng.ts).
 */
import type { Tick } from '../price';
import { substream, type Rng } from '../rng';
import type { SymbolConfig } from '../symbols/schema';
import { RTH_SECONDS, volumeBucket } from '../time';
import type { Zone } from '../zones';
import { eventStarts, eventTypes, regimes, type Regime } from './dayPlan';
import {
  MAX_REACTION_SECONDS,
  SCRIPTS,
  type EventType,
  type LevelReaction,
  type ReactionOutcome,
  type Script,
  type ScriptContext,
  reactionScript,
  type Second,
} from './events';

/**
 * Scales the second-to-second noise. A pure random walk carrying the whole daily
 * volatility would make 3min candles about twice as tall as Figure 1's, so most
 * of the daily move comes from the anchor instead.
 */
const NOISE_SHARE = 0.3;
/** Strength of the pull toward the anchor, per second. */
const PULL = 0.002;

/** Typical daily move in ticks. */
export function dailyMoveTicks(config: SymbolConfig, price: Tick): number {
  return price * config.dailyVolatility;
}

export function meanVolumeWeight(config: SymbolConfig): number {
  const curve = config.intradayVolumeCurve;
  return curve.reduce((a, b) => a + b, 0) / curve.length;
}

/** The longest look back for "recent" highs and lows. */
const RECENT_SECONDS = 10 * 60;
/** Share of the shift after an event left a second later: a half-life of 20 min. */
const SHIFT_DECAY = 0.999422550455916;
/** Price has reached a zone when it comes this close to its near edge, in ticks. */
const APPROACH_TICKS = 5;
/** It must have been this far away recently, so lingering isn't a new test. */
const CAME_FROM_TICKS = 20;
/** One zone isn't reacted to twice within this long. */
const ZONE_COOLDOWN = 30 * 60;
/** Quiet left between one script and the next reaction. */
const REACTION_GAP = 5 * 60;

export interface PlacedEvent {
  type: EventType;
  /** The second the script starts at. */
  sec: number;
  script: Script;
}

/** The zones as of the last closed 3-minute candle. */
export interface KnownZones {
  zones: readonly Zone[];
  knownAt: LevelReaction['knownAt'];
}

export interface Reactions {
  dayIndex: number;
  rng: Rng;
  known: () => KnownZones;
}

export interface DayPath {
  /** One price per RTH second, filled as far as `ensure` has been asked. */
  price: Int32Array;
  /** The scripted seconds; undefined where the market is on its own. */
  scripted: (Second | undefined)[];
  events: PlacedEvent[];
  reactions: LevelReaction[];
  /** Makes the price up to and including `sec`. */
  ensure: (sec: number) => void;
}

/** One price per RTH second, starting at `open`. */
export function pricePath(
  config: SymbolConfig,
  open: Tick,
  rng: Rng,
  planRng: Rng,
  eventRng: Rng,
  reacting?: Reactions,
): DayPath {
  const dayMove = dailyMoveTicks(config, open);
  const plan = regimes(dayMove, planRng);
  // Lengths depend on the draws, so each script gets its own stream and is
  // measured first, from a stand-in price.
  const types = eventTypes(planRng);
  const seeds = types.map(() => eventRng.int(0, 1_000_000_000));
  const run = (i: number, context: Omit<ScriptContext, 'rng'>) =>
    SCRIPTS[types[i] as EventType]({ ...context, rng: substream(seeds[i] as number, 'event') });
  const sides = types.map(() => (planRng.chance(0.5) ? 1 : -1) as 1 | -1);
  // Recent highs and lows only change how far an exhaustion pushes, not how long it takes.
  const lengths = types.map(
    (_, i) =>
      run(i, {
        d: sides[i] as 1 | -1,
        from: open,
        recentHigh: open,
        recentLow: open,
        iceberg: config.iceberg,
      }).seconds.length,
  );
  const starts = eventStarts(lengths, planRng);

  const noise = (dayMove / Math.sqrt(RTH_SECONDS)) * NOISE_SHARE;
  const mean = meanVolumeWeight(config);
  const price = new Int32Array(RTH_SECONDS);
  const scripted: (Second | undefined)[] = new Array<Second | undefined>(RTH_SECONDS);
  const events: PlacedEvent[] = [];
  price[0] = open;
  let x: number = open;
  let regime = 0;
  let base: number = open;
  let shift = 0;
  const anchorAt = (sec: number) => {
    while (sec >= (plan[regime] as Regime).endSec) base += (plan[regime++] as Regime).move;
    const { startSec, endSec, move } = plan[regime] as Regime;
    return base + (move * (sec - startSec)) / (endSec - startSec);
  };
  const reactions: LevelReaction[] = [];
  /** The first second after the last script. */
  let free = 0;
  let next = 1;

  /** Writes a script from `sec` on, and carries the walk on from where it ends. */
  const play = (sec: number, seconds: readonly Second[]) => {
    for (const second of seconds) {
      scripted[sec] = second;
      price[sec++] = second.price;
    }
    x = price[sec - 1] as number;
    shift = x - anchorAt(sec - 1);
    next = sec;
    free = sec + REACTION_GAP;
  };

  const cameFrom = (sec: number, level: Tick, a: 1 | -1) => {
    for (let t = Math.max(0, sec - RECENT_SECONDS); t < sec; t++) {
      if ((level - (price[t] as number)) * a >= CAME_FROM_TICKS) return true;
    }
    return false;
  };

  /** Starts a reaction if the walk's next price, `to`, reaches a zone. */
  const react = (sec: number, to: number): boolean => {
    if (!reacting || sec < free) return false;
    // Room for any reaction before the next event, so length never picks the outcome.
    const limit = starts[events.length] ?? RTH_SECONDS;
    if (sec + MAX_REACTION_SECONDS + REACTION_GAP > limit) return false;
    const from = price[sec - 1] as number;
    const { zones, knownAt } = reacting.known();
    for (const zone of zones) {
      // Inside a zone there is no way in to react to.
      if (from >= zone.low && from <= zone.high) continue;
      const a = from < zone.low ? 1 : -1;
      const near = a === 1 ? zone.low : zone.high;
      const far = a === 1 ? zone.high : zone.low;
      if ((near - from) * a <= APPROACH_TICKS) continue;
      if ((to - near) * a < -APPROACH_TICKS) continue;
      const tested = reactions.some(
        (r) => sec - r.startSec < ZONE_COOLDOWN && r.low <= zone.high && r.high >= zone.low,
      );
      if (tested || !cameFrom(sec, near, a)) continue;

      const { minor, major } = config.levelReactions;
      const strength = zone.hits >= major.hits ? 'major' : 'minor';
      const odds = strength === 'major' ? major : minor;
      const roll = reacting.rng.int(1, 100);
      const outcome: ReactionOutcome =
        roll <= odds.holdPct
          ? 'hold'
          : roll <= odds.holdPct + odds.falseBreakPct
            ? 'false_break'
            : 'breakout';
      // Whether there is a resting order is drawn without looking at the outcome.
      const { zoneReactionPct, filledPct, cancelledPct } = config.iceberg;
      const resting = reacting.rng.int(1, 100) <= zoneReactionPct;
      const filled = reacting.rng.int(1, Math.max(1, filledPct + cancelledPct)) <= filledPct;
      const ending = filled || cancelledPct === 0 ? 'filled' : 'cancelled';
      const { seconds, iceberg } = reactionScript(outcome, {
        rng: reacting.rng,
        a,
        from,
        near,
        far,
        iceberg: resting ? ending : undefined,
      });
      reactions.push({
        day: reacting.dayIndex,
        startSec: sec,
        endSec: sec + seconds.length - 1,
        price: zone.line,
        low: zone.low,
        high: zone.high,
        hits: zone.hits,
        strength,
        outcome,
        approach: a === 1 ? 'up' : 'down',
        knownAt,
        iceberg: iceberg && { ...iceberg, start: sec + iceberg.start, last: sec + iceberg.last },
      });
      play(sec, seconds);
      return true;
    }
    return false;
  };

  const step = () => {
    const sec = next;
    const i = events.length;
    if (sec === starts[i]) {
      let recentHigh = -Infinity;
      let recentLow = Infinity;
      for (let t = Math.max(0, sec - RECENT_SECONDS); t < sec; t++) {
        recentHigh = Math.max(recentHigh, price[t] as number);
        recentLow = Math.min(recentLow, price[t] as number);
      }
      const script = run(i, {
        d: sides[i] as 1 | -1,
        from: price[sec - 1] as number,
        recentHigh,
        recentLow,
        iceberg: config.iceberg,
      });
      events.push({ type: types[i] as EventType, sec, script });
      play(sec, script.seconds);
      return;
    }
    shift *= SHIFT_DECAY;
    const weight = config.intradayVolumeCurve[volumeBucket(sec)] as number;
    const to =
      x + PULL * (anchorAt(sec) + shift - x) + noise * Math.sqrt(weight / mean) * rng.normal();
    if (react(sec, Math.round(to))) return;
    x = to;
    price[sec] = Math.round(x);
    next = sec + 1;
  };

  const ensure = (sec: number) => {
    const until = Math.min(sec, RTH_SECONDS - 1);
    while (next <= until) step();
  };
  return { price, scripted, events, reactions, ensure };
}
