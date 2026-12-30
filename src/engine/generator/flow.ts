/**
 * Aggressive volume per second and price level (HANDOFF §5.1 step 3).
 *
 * Volume follows the intraday curve with noise, is spread over the levels traded
 * that second, and is split into bid and ask by the direction of the move, the recent trend and a
 * slowly changing buying or selling pressure.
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
const PRESSURE_HALF_LIFE = 60;
const PRESSURE_DECAY = 0.5 ** (1 / PRESSURE_HALF_LIFE);
const SECOND_NOISE = 0.15;
const LEVEL_NOISE = 0.25;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * Appends one day of flow along `path` to the builder's current day.
 * `pressureRng` only moves shares between bid and ask, never changes volume.
 */
export function addDayFlow(
  builder: TapeBuilder,
  config: SymbolConfig,
  path: Int32Array,
  rng: Rng,
  pressureRng: Rng,
): void {
  let trend = 0;
  let pressure = 0;
  const curveTotal = config.intradayVolumeCurve.reduce((a, b) => a + b, 0);
  let activity = 1;
  for (let sec = 0; sec < RTH_SECONDS; sec++) {
    if (sec % 60 === 0) activity = rng.range(...MINUTE_ACTIVITY);
    const price = path[sec] as Tick;
    const previous = sec > 0 ? (path[sec - 1] as Tick) : price;
    const low = Math.min(previous, price) - (rng.chance(WICK_CHANCE) ? 1 : 0);
    const high = Math.max(previous, price) + (rng.chance(WICK_CHANCE) ? 1 : 0);

    const weight = config.intradayVolumeCurve[volumeBucket(sec)] as number;
    const base = (config.avgDailyVolume * weight) / curveTotal / VOLUME_BUCKET_SECONDS;
    const burst = rng.chance(BURST_CHANCE) ? rng.range(...BURST) : rng.range(...QUIET);
    const volume = (base * activity * burst) / NOISE_MEAN;

    trend += (price - previous - trend) / TREND_SECONDS;
    pressure =
      PRESSURE_DECAY * pressure +
      Math.sqrt(1 - PRESSURE_DECAY ** 2) * PRESSURE_SD * pressureRng.normal();
    const askShare =
      0.5 +
      Math.sign(price - previous) * DIRECTION_BIAS +
      TREND_BIAS * Math.tanh(trend / TREND_SCALE) +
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
      const share = clamp(askShare + rng.range(-LEVEL_NOISE, LEVEL_NOISE), 0, 1);
      const askVol = Math.round(shares * share);
      if (shares > 0) levels.push({ price: p, askVol, bidVol: shares - askVol });
    }
    builder.addSecond(sec, price, levels);
  }
}
