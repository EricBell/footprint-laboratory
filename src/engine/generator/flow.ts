/**
 * Aggressive volume per second and price level (HANDOFF §5.1 step 3).
 *
 * Volume follows the intraday curve with noise, is spread over the levels traded
 * that second, and is split into bid and ask by the direction of the move, the recent trend and a
 * slowly changing buying or selling pressure.
 *
 * Volume is evened out across prices: a price the path only brushes gets as much
 * per second as its few visits can carry, and turning points get more. Without
 * this, the highs and lows of candles are tiny rows and EXH means nothing.
 *
 * Only `+ - * /` and `Math.sqrt` are used on the numbers that reach the tape, so
 * every browser builds the same market (see rng.ts).
 */
import type { Tick } from '../price';
import type { Rng } from '../rng';
import type { SymbolConfig } from '../symbols/schema';
import type { TapeBuilder } from '../tape';
import { RTH_SECONDS, VOLUME_BUCKET_SECONDS, volumeBucket } from '../time';

/** Chance a second also trades one tick beyond its path, on each side. */
const WICK_CHANCE = 0.35;
/** Share of seconds that are bursts, much busier than usual. */
const BURST_CHANCE = 0.03;
const QUIET = [0.2, 1.4] as const;
const BURST = [3, 8] as const;
/** Each minute has its own activity level, so bars differ from each other. */
const MINUTE_ACTIVITY = [0.4, 1.6] as const;
/** Average of the per-second noise, divided out to keep daily volume on target. */
const NOISE_MEAN =
  (1 - BURST_CHANCE) * ((QUIET[0] + QUIET[1]) / 2) + BURST_CHANCE * ((BURST[0] + BURST[1]) / 2);
/** How far an up or down second tilts the aggressor split from 50/50. */
const DIRECTION_BIAS = 0.1;
/** Further tilt while the price has been trending: at most this much. */
const TREND_BIAS = 0.14;
/** Seconds the trend (average move per second) looks back over. */
const TREND_SECONDS = 45;
/** Average move, in ticks per second, that gives about 3/4 of TREND_BIAS. */
const TREND_SCALE = 0.3;
/** Buying or selling pressure that lasts, whatever the price does. */
const PRESSURE_SD = 0.08;
/** Share of the pressure left after one second: a half-life of 60 s (0.5^(1/60)). */
const PRESSURE_DECAY = 0.988514020352896;
/** Seconds either side that decide how often a price is visited and where it turns. */
const NEARBY_SECONDS = 20;
/** Extra volume at a local high or low. */
const TURN_BOOST = 6;
/** Chance a turn is a finished auction: the extreme price trades on one side only. */
const FINISHED_CHANCE = 0.4;
const SECOND_NOISE = 0.15;
const LEVEL_NOISE = 0.25;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** An S-curve from -1 to 1, like tanh but the same in every browser. */
const softSign = (x: number) => x / Math.sqrt(1 + x * x);

interface Nearby {
  /** Highest and lowest price within NEARBY_SECONDS of each second. */
  high: Int32Array;
  low: Int32Array;
  /** How much of the day's volume each second should carry, averaging 1. */
  weight: Float64Array;
}

function nearby(config: SymbolConfig, path: Int32Array): Nearby {
  const high = new Int32Array(path.length);
  const low = new Int32Array(path.length);
  const weight = new Float64Array(path.length);
  let plain = 0;
  let weighted = 0;
  for (let s = 0; s < path.length; s++) {
    const price = path[s] as number;
    let top = price;
    let bottom = price;
    let visits = 0;
    const end = Math.min(path.length - 1, s + NEARBY_SECONDS);
    for (let t = Math.max(0, s - NEARBY_SECONDS); t <= end; t++) {
      const other = path[t] as number;
      top = Math.max(top, other);
      bottom = Math.min(bottom, other);
      if (other === price) visits++;
    }
    high[s] = top;
    low[s] = bottom;
    weight[s] = (price === top || price === bottom ? TURN_BOOST : 1) / visits;
    const curve = config.intradayVolumeCurve[volumeBucket(s)] as number;
    plain += curve;
    weighted += curve * (weight[s] as number);
  }
  // Keep the day's total volume where it was.
  for (let s = 0; s < path.length; s++) weight[s] = ((weight[s] as number) * plain) / weighted;
  return { high, low, weight };
}

/**
 * Appends one day of flow along `path` to the builder's current day.
 * `pressureRng` only moves shares between bid and ask, never changes volume.
 * `finishedRng` decides which turns trade on one side only.
 */
export function addDayFlow(
  builder: TapeBuilder,
  config: SymbolConfig,
  path: Int32Array,
  rng: Rng,
  pressureRng: Rng,
  finishedRng: Rng,
): void {
  const near = nearby(config, path);
  // One decision per turning price, kept while the path stays around it.
  const turns = new Map<string, { sec: number; finished: boolean }>();
  const isFinished = (key: string, sec: number) => {
    let turn = turns.get(key);
    if (!turn || sec - turn.sec > NEARBY_SECONDS) {
      turn = { sec, finished: finishedRng.chance(FINISHED_CHANCE) };
      turns.set(key, turn);
    }
    turn.sec = sec;
    return turn.finished;
  };
  let trend = 0;
  let pressure = 0;
  const curveTotal = config.intradayVolumeCurve.reduce((a, b) => a + b, 0);
  let activity = 1;
  for (let sec = 0; sec < RTH_SECONDS; sec++) {
    if (sec % 60 === 0) activity = rng.range(...MINUTE_ACTIVITY);
    const price = path[sec] as Tick;
    const previous = sec > 0 ? (path[sec - 1] as Tick) : price;
    // A wick never reaches past the nearby range: it would leave a tiny new extreme.
    const top = near.high[sec] as number;
    const bottom = near.low[sec] as number;
    const down = rng.chance(WICK_CHANCE) ? 1 : 0;
    const up = rng.chance(WICK_CHANCE) ? 1 : 0;
    // (`previous` can lie just outside this window, so the path itself is kept.)
    const low = Math.min(previous, price, Math.max(bottom, Math.min(previous, price) - down));
    const high = Math.max(previous, price, Math.min(top, Math.max(previous, price) + up));
    const finishedHigh = high === top && isFinished(`high ${top}`, sec);
    const finishedLow = low === bottom && isFinished(`low ${bottom}`, sec);

    const weight = config.intradayVolumeCurve[volumeBucket(sec)] as number;
    const base = (config.avgDailyVolume * weight) / curveTotal / VOLUME_BUCKET_SECONDS;
    const burst = rng.chance(BURST_CHANCE) ? rng.range(...BURST) : rng.range(...QUIET);
    const volume = ((base * activity * burst) / NOISE_MEAN) * (near.weight[sec] as number);

    trend += (price - previous - trend) / TREND_SECONDS;
    pressure =
      PRESSURE_DECAY * pressure +
      Math.sqrt(1 - PRESSURE_DECAY ** 2) * PRESSURE_SD * pressureRng.normal();
    const askShare =
      0.5 +
      Math.sign(price - previous) * DIRECTION_BIAS +
      TREND_BIAS * softSign(trend / TREND_SCALE) +
      pressure +
      rng.range(-SECOND_NOISE, SECOND_NOISE);

    // The level where the second ended gets double weight.
    const weights: number[] = [];
    for (let p = low; p <= high; p++) weights.push(rng.range(0.3, 1) * (p === price ? 2 : 1));
    const weightTotal = weights.reduce((a, b) => a + b, 0);

    const levels = [];
    for (let p = low; p <= high; p++) {
      let shares = Math.floor((volume * (weights[p - low] as number)) / weightTotal);
      if (p === price) shares = Math.max(1, shares);
      let share = clamp(askShare + rng.range(-LEVEL_NOISE, LEVEL_NOISE), 0, 1);
      // A finished auction: only sellers at the high, only buyers at the low.
      if (high > low && finishedHigh && p === high) share = 0;
      if (high > low && finishedLow && p === low) share = 1;
      const askVol = Math.round(shares * share);
      if (shares > 0) levels.push({ price: p, askVol, bidVol: shares - askVol });
    }
    builder.addSecond(sec, price, levels);
  }
}
