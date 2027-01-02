/** What the chart draws: the bars revealed so far and how to label them. */
import {
  BarCache,
  TICK_MULTIPLIERS,
  buildStrip,
  DEFAULT_EMA_PERIOD,
  ema,
  findZones,
  groupBubbles,
  nearestZones,
  openingRange,
  vwapBySecond,
  type Bar,
  type Bubble,
  type MarkerLayout,
  type OpeningRange,
  type Revealed,
  type ShownZone,
  type StripCell,
  type TickMultiplier,
  type Timeframe,
  type Zone,
} from '../analytics';
import {
  RTH_LAST_SEC,
  getSymbolConfig,
  type LevelReaction,
  type MarketEvent,
  type SessionData,
  type SymbolConfig,
  zoneSettings,
} from '../engine';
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
  /** Today's opening range; null before the first trade. */
  openingRange: OpeningRange | null;
  /** The support and resistance levels nearest the last price, ascending. */
  /**
   * The support and resistance zones nearest the last price, ascending. With
   * `?debug`, each also has its strength.
   */
  zones: (ShownZone & { strength?: LevelReaction['strength'] })[];
  /** The large-order markers so far; empty with NL3 Order Flow off. */
  bubbles: Bubble[];
  markerLayout: MarkerLayout;
  /** The answer key, for `?debug` only: empty otherwise. */
  events: PlacedSpan[];
  /** What price did at levels so far, also for `?debug` only. */
  reactions: PlacedReaction[];
  /** Drill answers, in a replay. */
  notes: { index: number; price: number; text: string; right: boolean }[];
  /** The candles a drill was about, once it is answered. */
  highlight: { from: number; to: number; price: number } | null;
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

/** An event on the bars revealed so far. */
export interface PlacedSpan {
  id: number;
  type: MarketEvent['type'];
  direction: MarketEvent['direction'];
  price: number;
  /** Indexes of the bars holding the signature's first and last revealed second. */
  from: number;
  signatureEnd: number;
  /** Index of the last revealed bar of the follow-through. */
  to: number;
}

/** A level reaction on the bars revealed so far. */
export interface PlacedReaction {
  outcome: LevelReaction['outcome'];
  strength: LevelReaction['strength'];
  price: number;
  low: number;
  high: number;
  from: number;
  to: number;
}

/** Keeps the spans that have started, and finds the bar of any of their seconds. */
function placer<T extends { day: number; startSec: number }>(
  spans: readonly T[],
  bars: readonly Bar[],
  upTo: Revealed,
  barSeconds: number,
) {
  const index = new Map(bars.map((bar, i) => [`${bar.day}:${bar.startSec}`, i]));
  return spans
    .filter((e) => e.day < upTo.day || (e.day === upTo.day && e.startSec <= upTo.sec))
    .map((span) => ({
      span,
      at: (sec: number) => {
        const shown = span.day === upTo.day ? Math.min(sec, upTo.sec) : sec;
        return index.get(`${span.day}:${shown - (shown % barSeconds)}`) as number;
      },
    }));
}

function placeEvents(
  events: readonly MarketEvent[],
  bars: readonly Bar[],
  upTo: Revealed,
  barSeconds: number,
): PlacedSpan[] {
  return placer(events, bars, upTo, barSeconds).map(({ span: e, at }) => ({
    id: e.id,
    type: e.type,
    direction: e.direction,
    price: e.price,
    from: at(e.startSec),
    signatureEnd: at(e.revealSec),
    to: at(e.endSec),
  }));
}

function placeReactions(
  reactions: readonly LevelReaction[],
  bars: readonly Bar[],
  upTo: Revealed,
  barSeconds: number,
): PlacedReaction[] {
  return placer(reactions, bars, upTo, barSeconds).map(({ span: r, at }) => ({
    outcome: r.outcome,
    strength: r.strength,
    price: r.price,
    low: r.low,
    high: r.high,
    from: at(r.startSec),
    to: at(r.endSec),
  }));
}

function placeHighlight(
  { fromSec, toSec, price }: { fromSec: number; toSec: number; price: number },
  bars: readonly Bar[],
  day: number,
  barSeconds: number,
) {
  const at = (sec: number) =>
    bars.findIndex((bar) => bar.day === day && bar.startSec === sec - (sec % barSeconds));
  const from = at(fromSec);
  const to = at(toSec);
  return from < 0 || to < 0 ? null : { from, to, price };
}

export interface ChartDataOptions {
  /** Keeps closed bars between calls; pass the same one for the same session. */
  cache?: BarCache;
  /** Ticks per footprint row; the symbol's default if not given. */
  tickMult?: TickMultiplier;
  emaPeriod?: number;
  /** Seconds from the open that make the opening range; 15 minutes if not given. */
  openingRangeSec?: number;
  /** Today's events only, as a replay shows them. */
  answerKey?: boolean;
  /** Today's notes, shown once their second is reached. */
  notes?: readonly { sec: number; price: number; text: string; right: boolean }[];
  /** Include the event spans (`?debug`). */
  debug?: boolean;
  /** Show the time left in the current bar. */
  countdown?: boolean;
  /** How to lay out the large-order markers; none if not given. */
  markers?: MarkerLayout | null;
  /** Today's seconds and the price to point out. */
  highlight?: { fromSec: number; toSec: number; price: number } | null;
}

const zoneMemo = new WeakMap<BarCache, { bars: number; zones: Zone[] }>();

/** All zones as of the last closed 3-minute candle; worked out again when one closes. */
function zonesAt(
  cache: BarCache,
  upTo: Revealed,
  mult: TickMultiplier,
  config: SymbolConfig,
): Zone[] {
  const candles = cache.get(3, mult).buildClosed(upTo);
  let memo = zoneMemo.get(cache);
  if (memo?.bars !== candles.length) {
    memo = { bars: candles.length, zones: findZones(candles, zoneSettings(config)) };
    zoneMemo.set(cache, memo);
  }
  return memo.zones;
}

export function chartData(
  session: SessionData,
  timeframe: Timeframe,
  revealed: Revealed,
  {
    cache = new BarCache(session.tape),
    tickMult,
    emaPeriod = DEFAULT_EMA_PERIOD,
    openingRangeSec,
    countdown = false,
    debug = false,
    markers = null,
    highlight = null,
    answerKey = false,
    notes = [],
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
    openingRange: started
      ? openingRange(session.tape, revealed.day, revealed.sec, openingRangeSec)
      : null,
    zones: (price === undefined ? [] : nearestZones(zonesAt(cache, upTo, mult, config), price)).map(
      (zone) =>
        debug
          ? { ...zone, strength: zone.hits >= config.levelReactions.major.hits ? 'major' : 'minor' }
          : zone,
    ),
    events:
      debug || answerKey
        ? placeEvents(
            answerKey ? session.events.filter((e) => e.day === revealed.day) : session.events,
            bars,
            upTo,
            timeframe * 60,
          )
        : [],
    notes: notes.flatMap(({ sec, ...note }) => {
      const start = sec - (sec % (timeframe * 60));
      const index = bars.findIndex((bar) => bar.day === revealed.day && bar.startSec === start);
      return sec <= revealed.sec && index >= 0 ? [{ ...note, index }] : [];
    }),
    reactions: debug ? placeReactions(session.reactions, bars, upTo, timeframe * 60) : [],
    forming: open,
    highlight: highlight && placeHighlight(highlight, bars, revealed.day, timeframe * 60),
    bubbles: markers ? groupBubbles(session.l3, session.icebergs, upTo, timeframe, markers) : [],
    markerLayout: markers ?? 'atPrice',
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
