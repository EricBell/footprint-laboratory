/**
 * Bar builder (HANDOFF §6.1): groups the tape into bars for any timeframe and
 * tick multiplier. Regrouping never touches the market.
 *
 * A bar covers seconds `[k·tf·60, (k+1)·tf·60)` of one day. It is closed once
 * its last second has been revealed, and a closed bar is built only once. A bar
 * without any trades is left out.
 */
import { RTH_SECONDS, isRthSec, type Tape, type Tick } from '../engine';

export const TIMEFRAMES = [1, 3, 5] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

export const TICK_MULTIPLIERS = [1, 2, 4, 5, 10, 20] as const;
export type TickMultiplier = (typeof TICK_MULTIPLIERS)[number];

/** A moment in the session: everything up to and including it is revealed. */
export interface Revealed {
  day: number;
  sec: number;
}

export interface BarRow {
  /** Lowest tick of the row: the row holds `[price, price + tickMult)`. */
  price: Tick;
  bidVol: number;
  askVol: number;
}

export interface Bar {
  day: number;
  /** First session second the bar covers. */
  startSec: number;
  open: Tick;
  high: Tick;
  low: Tick;
  close: Tick;
  /** Total shares: always `bidVol + askVol`. */
  volume: number;
  bidVol: number;
  askVol: number;
  /**
   * Ascending and contiguous from the low's row to the high's row, so
   * `rows[i - 1]` is the price level right below `rows[i]`. A level that never
   * traded has zero volume.
   */
  rows: BarRow[];
}

/** Adds one second of the tape to a bar. Returns the bar, creating it on the first trade. */
function addSecond(
  bar: Bar | null,
  tape: Tape,
  tickMult: number,
  day: number,
  startSec: number,
  sec: number,
): Bar | null {
  const index = tape.secIndex.get(day) as Uint32Array;
  const from = index[sec] as number;
  const to = index[sec + 1] as number;
  if (from === to) return bar;
  const last = (tape.last.get(day) as Int32Array)[sec] as Tick;
  const b: Bar = bar ?? {
    day,
    startSec,
    open: last,
    high: -Infinity,
    low: Infinity,
    close: last,
    volume: 0,
    bidVol: 0,
    askVol: 0,
    rows: [],
  };
  b.close = last;
  for (let i = from; i < to; i++) {
    const price = tape.price[i] as Tick;
    const bidVol = tape.bidVol[i] as number;
    const askVol = tape.askVol[i] as number;
    b.high = Math.max(b.high, price);
    b.low = Math.min(b.low, price);
    b.bidVol += bidVol;
    b.askVol += askVol;
    b.volume += bidVol + askVol;
    const row = rowAt(b.rows, Math.floor(price / tickMult) * tickMult, tickMult);
    row.bidVol += bidVol;
    row.askVol += askVol;
  }
  return b;
}

/** The row at `price`, extending the contiguous list down or up to reach it. */
function rowAt(rows: BarRow[], price: Tick, step: number): BarRow {
  const empty = (p: Tick): BarRow => ({ price: p, bidVol: 0, askVol: 0 });
  if (rows.length === 0) rows.push(empty(price));
  while (price < (rows[0] as BarRow).price) rows.unshift(empty((rows[0] as BarRow).price - step));
  while (price > (rows.at(-1) as BarRow).price)
    rows.push(empty((rows.at(-1) as BarRow).price + step));
  return rows[(price - (rows[0] as BarRow).price) / step] as BarRow;
}

/** The bars of one (timeframe, tick multiplier) pair over one tape. */
export class BarSeries {
  private readonly tfSeconds: number;
  private readonly days: number[];
  /** Closed bars built so far, oldest first. */
  private readonly closed: Bar[] = [];
  /** The next bar slot to build: position in `days` and its first second. */
  private nextDay = 0;
  private nextStart = 0;
  private forming: { day: number; startSec: number; nextSec: number; bar: Bar | null } | null =
    null;

  constructor(
    private readonly tape: Tape,
    readonly timeframe: Timeframe,
    readonly tickMult: TickMultiplier,
  ) {
    this.tfSeconds = timeframe * 60;
    this.days = [...tape.secIndex.keys()].sort((a, b) => a - b);
  }

  /** Every bar that is closed at `upTo`, oldest first. The bars are shared: don't change them. */
  buildClosed(upTo: Revealed): Bar[] {
    checkSec(upTo.sec);
    while (this.nextDay < this.days.length) {
      const day = this.days[this.nextDay] as number;
      if (!this.isClosed(day, this.nextStart, upTo)) break;
      let bar: Bar | null = null;
      for (let sec = this.nextStart; sec < this.nextStart + this.tfSeconds; sec++) {
        bar = addSecond(bar, this.tape, this.tickMult, day, this.nextStart, sec);
      }
      if (bar) this.closed.push(bar);
      this.nextStart += this.tfSeconds;
      if (this.nextStart >= RTH_SECONDS) {
        this.nextDay++;
        this.nextStart = 0;
      }
    }
    // The cache may reach past `upTo` (replay can go back), so cut it there.
    let n = this.closed.length;
    while (n > 0) {
      const bar = this.closed[n - 1] as Bar;
      if (this.isClosed(bar.day, bar.startSec, upTo)) break;
      n--;
    }
    return this.closed.slice(0, n);
  }

  /**
   * The bar containing second `sec` of `day`, as it looks at that second. Only
   * the seconds since the previous call are added. Null before its first trade.
   */
  updateForming(sec: number, day = 0): Bar | null {
    checkSec(sec);
    if (!this.tape.secIndex.has(day)) throw new RangeError(`day ${day} is not on the tape`);
    const startSec = sec - (sec % this.tfSeconds);
    let state = this.forming;
    if (!state || state.day !== day || state.startSec !== startSec || sec < state.nextSec - 1) {
      state = this.forming = { day, startSec, nextSec: startSec, bar: null };
    }
    for (; state.nextSec <= sec; state.nextSec++) {
      state.bar = addSecond(state.bar, this.tape, this.tickMult, day, startSec, state.nextSec);
    }
    // A copy, so a bar the caller holds doesn't change under it.
    return state.bar && { ...state.bar, rows: state.bar.rows.map((row) => ({ ...row })) };
  }

  private isClosed(day: number, startSec: number, upTo: Revealed): boolean {
    return day < upTo.day || (day === upTo.day && startSec + this.tfSeconds - 1 <= upTo.sec);
  }
}

function checkSec(sec: number): void {
  if (!isRthSec(sec)) throw new RangeError(`second ${sec} is outside RTH`);
}

/** Cache of bar series over one tape, keyed by (timeframe, tick multiplier). */
export class BarCache {
  private readonly series = new Map<string, BarSeries>();

  constructor(private readonly tape: Tape) {}

  get(timeframe: Timeframe, tickMult: TickMultiplier): BarSeries {
    const key = `${timeframe}x${tickMult}`;
    let series = this.series.get(key);
    if (!series) {
      series = new BarSeries(this.tape, timeframe, tickMult);
      this.series.set(key, series);
    }
    return series;
  }
}
