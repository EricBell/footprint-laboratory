/** What the chart draws: the bars revealed so far and how to label them. */
import {
  BarCache,
  TICK_MULTIPLIERS,
  buildStrip,
  DEFAULT_EMA_PERIOD,
  ema,
  findLevels,
  nearestLevels,
  openingRangeHigh,
  swingTurns,
  vwapBySecond,
  type Bar,
  type Level,
  type OpeningRangeHigh,
  type Revealed,
  type ShownLevel,
  type StripCell,
  type TickMultiplier,
  type Timeframe,
} from '../analytics';
import { RTH_LAST_SEC, getSymbolConfig, type SessionData, type SymbolConfig } from '../engine';
import { formatCountdown } from './format';

export interface ChartData {
  /** Oldest first; the forming bar, if any, is last. */
  bars: Bar[];
  /** True while the last bar is still being built. */
  forming: boolean;
  /** One per bar. */
  strip: StripCell[];
  /** EMA of the closes at each bar, in ticks. */
  ema: number[];
  /** VWAP at each of today's bars, in ticks; null on history bars. */
  vwap: (number | null)[];
  /** Today's opening range high; null before the first trade. */
  orh: OpeningRangeHigh | null;
  /** The support and resistance levels nearest the last price, ascending. */
  levels: ShownLevel[];
  symbol: string;
  name: string;
  timeframe: Timeframe;
  tickMult: TickMultiplier;
  tickSize: number;
  /** Day index → date. */
  dates: Map<number, string>;
  /** Time left in the forming bar, as mm:ss; null when nothing is playing. */
  countdown: string | null;
}

export interface ChartDataOptions {
  /** Keeps closed bars between calls; pass the same one for the same session. */
  cache?: BarCache;
  /** Ticks per footprint row; the symbol's default if not given. */
  tickMult?: TickMultiplier;
  emaPeriod?: number;
  /** Show the time left in the current bar. */
  countdown?: boolean;
}

const levelMemo = new WeakMap<BarCache, { bars: number; levels: Level[] }>();

/** All levels as of the last closed 1-minute bar; worked out again when one closes. */
function levelsAt(
  cache: BarCache,
  upTo: Revealed,
  mult: TickMultiplier,
  config: SymbolConfig,
): Level[] {
  const minutes = cache.get(1, mult).buildClosed(upTo);
  let memo = levelMemo.get(cache);
  if (memo?.bars !== minutes.length) {
    const turns = swingTurns(minutes, config.reversalTicks);
    memo = { bars: minutes.length, levels: findLevels(turns, config.levelHitTolerance) };
    levelMemo.set(cache, memo);
  }
  return memo.levels;
}

export function chartData(
  session: SessionData,
  timeframe: Timeframe,
  revealed: Revealed,
  {
    cache = new BarCache(session.tape),
    tickMult,
    emaPeriod = DEFAULT_EMA_PERIOD,
    countdown = false,
  }: ChartDataOptions = {},
): ChartData {
  // A negative second means nothing of that day is revealed yet: history only.
  const started = revealed.sec >= 0;
  const upTo = started ? revealed : { day: revealed.day - 1, sec: RTH_LAST_SEC };
  const config = getSymbolConfig(session.symbol);
  const mult = tickMult ?? TICK_MULTIPLIERS.find((m) => m === config.defaultTickMultiplier) ?? 1;
  const series = cache.get(timeframe, mult);
  const bars = series.buildClosed(upTo);
  const forming = started ? series.updateForming(revealed.sec, revealed.day) : null;
  const last = bars.at(-1);
  // At a bar's last second it is already among the closed ones.
  const open =
    forming !== null && !(last?.day === forming.day && last.startSec === forming.startSec);
  if (open) bars.push(forming);
  const price = bars.at(-1)?.close;
  const vwap = started ? vwapBySecond(session.tape, revealed.day) : null;
  return {
    bars,
    ema: ema(
      bars.map((bar) => bar.close),
      emaPeriod,
    ),
    // At the bar's last second, or now for the forming one.
    vwap: bars.map((bar) =>
      vwap && bar.day === revealed.day
        ? (vwap[Math.min(bar.startSec + timeframe * 60 - 1, revealed.sec)] as number)
        : null,
    ),
    orh: started ? openingRangeHigh(session.tape, revealed.day, revealed.sec) : null,
    levels: price === undefined ? [] : nearestLevels(levelsAt(cache, upTo, mult, config), price),
    forming: open,
    strip: buildStrip(bars),
    symbol: config.symbol,
    name: config.name,
    timeframe,
    tickMult: mult,
    tickSize: config.tickSize,
    dates: new Map(session.days.map((d) => [d.dayIndex, d.date])),
    countdown: countdown && started ? formatCountdown(timeframe * 60, revealed.sec) : null,
  };
}
