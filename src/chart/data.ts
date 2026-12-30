/** What the chart draws: the bars revealed so far and how to label them. */
import {
  BarSeries,
  TICK_MULTIPLIERS,
  buildStrip,
  type Bar,
  type Revealed,
  type StripCell,
  type TickMultiplier,
  type Timeframe,
} from '../analytics';
import { getSymbolConfig, type SessionData } from '../engine';

export interface ChartData {
  /** Oldest first; the forming bar, if any, is last. */
  bars: Bar[];
  /** One per bar. */
  strip: StripCell[];
  symbol: string;
  name: string;
  timeframe: Timeframe;
  tickMult: TickMultiplier;
  tickSize: number;
  /** Day index → date. */
  dates: Map<number, string>;
}

export function chartData(
  session: SessionData,
  timeframe: Timeframe,
  revealed: Revealed,
): ChartData {
  const config = getSymbolConfig(session.symbol);
  const mult = TICK_MULTIPLIERS.find((m) => m === config.defaultTickMultiplier) ?? 1;
  const series = new BarSeries(session.tape, timeframe, mult);
  const bars = series.buildClosed(revealed);
  const forming = series.updateForming(revealed.sec, revealed.day);
  const last = bars.at(-1);
  // At a bar's last second it is already among the closed ones.
  if (forming && !(last?.day === forming.day && last.startSec === forming.startSec)) {
    bars.push(forming);
  }
  return {
    bars,
    strip: buildStrip(bars),
    symbol: config.symbol,
    name: config.name,
    timeframe,
    tickMult: mult,
    tickSize: config.tickSize,
    dates: new Map(session.days.map((d) => [d.dayIndex, d.date])),
  };
}
