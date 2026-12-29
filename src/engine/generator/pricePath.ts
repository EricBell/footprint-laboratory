/**
 * The per-second price process (HANDOFF §5.1 step 2), v0: no events.
 *
 * A slow "anchor" line runs through a random waypoint every 30 minutes and gives
 * the day its shape. The price is a random walk pulled toward that anchor, with
 * volatility following the intraday volume curve.
 *
 * Only `+ - * /` and `Math.sqrt` are used, so every browser gets the same path
 * (see rng.ts).
 */
import type { Tick } from '../price';
import type { Rng } from '../rng';
import type { SymbolConfig } from '../symbols/schema';
import { RTH_SECONDS, volumeBucket } from '../time';

const WAYPOINT_SECONDS = 30 * 60;
/** Fraction of the daily move that the anchor line travels (standard deviation). */
const TREND_SHARE = 0.7;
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

/** One price per RTH second, starting at `open`. */
export function pricePath(config: SymbolConfig, open: Tick, rng: Rng): Int32Array {
  const dayMove = dailyMoveTicks(config, open);
  const segments = RTH_SECONDS / WAYPOINT_SECONDS;
  const segmentSd = (dayMove * TREND_SHARE) / Math.sqrt(segments);
  const waypoints = [open as number];
  for (let i = 0; i < segments; i++) {
    waypoints.push((waypoints[i] as number) + rng.normal() * segmentSd);
  }

  const noise = (dayMove / Math.sqrt(RTH_SECONDS)) * NOISE_SHARE;
  const mean = meanVolumeWeight(config);
  const path = new Int32Array(RTH_SECONDS);
  path[0] = open;
  let x: number = open;
  for (let sec = 1; sec < RTH_SECONDS; sec++) {
    const i = Math.floor(sec / WAYPOINT_SECONDS);
    const from = waypoints[i] as number;
    const to = waypoints[i + 1] as number;
    const anchor = from + ((to - from) * (sec % WAYPOINT_SECONDS)) / WAYPOINT_SECONDS;
    const weight = config.intradayVolumeCurve[volumeBucket(sec)] as number;
    x += PULL * (anchor - x) + noise * Math.sqrt(weight / mean) * rng.normal();
    path[sec] = Math.round(x);
  }
  return path;
}
