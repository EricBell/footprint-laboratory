/**
 * The per-second price process (HANDOFF §5.1 step 2).
 *
 * An "anchor" line follows the day's regimes and gives it its shape. The price
 * is a random walk pulled toward that anchor, with volatility following the
 * intraday volume curve. While an event is active its script sets the price
 * instead, and the anchor is shifted to carry on from where the event left off.
 *
 * Only `+ - * /` and `Math.sqrt` are used, so every browser gets the same path
 * (see rng.ts).
 */
import type { Tick } from '../price';
import { substream, type Rng } from '../rng';
import type { SymbolConfig } from '../symbols/schema';
import { RTH_SECONDS, volumeBucket } from '../time';
import { eventStarts, eventTypes, regimes, type Regime } from './dayPlan';
import { SCRIPTS, type EventType, type Script, type ScriptContext, type Second } from './events';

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

export interface PlacedEvent {
  type: EventType;
  /** The second the script starts at. */
  sec: number;
  script: Script;
}

export interface DayPath {
  /** One price per RTH second. */
  price: Int32Array;
  /** The scripted seconds; undefined where the market is on its own. */
  scripted: (Second | undefined)[];
  events: PlacedEvent[];
}

/** One price per RTH second, starting at `open`. */
export function pricePath(
  config: SymbolConfig,
  open: Tick,
  rng: Rng,
  planRng: Rng,
  eventRng: Rng,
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
      run(i, { d: sides[i] as 1 | -1, from: open, recentHigh: open, recentLow: open }).seconds
        .length,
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
  for (let sec = 1; sec < RTH_SECONDS; sec++) {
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
      });
      events.push({ type: types[i] as EventType, sec, script });
      for (const second of script.seconds) {
        scripted[sec] = second;
        price[sec++] = second.price;
      }
      x = price[--sec] as number;
      shift = x - anchorAt(sec);
      continue;
    }
    shift *= SHIFT_DECAY;
    const weight = config.intradayVolumeCurve[volumeBucket(sec)] as number;
    x += PULL * (anchorAt(sec) + shift - x) + noise * Math.sqrt(weight / mean) * rng.normal();
    price[sec] = Math.round(x);
  }
  return { price, scripted, events };
}
