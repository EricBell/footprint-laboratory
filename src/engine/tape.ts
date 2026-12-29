/**
 * The tape (HANDOFF §4): every traded share of a session, in columns.
 *
 * One row per (day, second, price level), sorted by that key. Every number on
 * screen is derived from it.
 *
 * Rows inside one second are ordered by price, not by time, so the tape also
 * keeps the last traded price of each second. Candle open and close come from it.
 */
import type { Tick } from './price';
import { RTH_SECONDS } from './time';

export interface Tape {
  /** Number of rows. */
  length: number;
  day: Int8Array;
  sec: Uint16Array;
  price: Int32Array;
  /** Shares sold by aggressive sellers (hit the bid). */
  bidVol: Uint32Array;
  /** Shares bought by aggressive buyers (lifted the ask). */
  askVol: Uint32Array;
  /**
   * Per day: `RTH_SECONDS + 1` row offsets. The rows of second `s` are
   * `[idx[s], idx[s + 1])`; a second without trades gives an empty range.
   */
  secIndex: Map<number, Uint32Array>;
  /** Per day: the last traded price of each second (`RTH_SECONDS` entries). */
  last: Map<number, Int32Array>;
}

export class TapeBuilder {
  private length = 0;
  private day: Int8Array;
  private sec: Uint16Array;
  private price: Int32Array;
  private bidVol: Uint32Array;
  private askVol: Uint32Array;
  private readonly secIndex = new Map<number, Uint32Array>();
  private readonly last = new Map<number, Int32Array>();
  private currentDay: number | null = null;
  private nextSec = 0;

  constructor(capacity = 1024) {
    const n = Math.max(1, capacity);
    this.day = new Int8Array(n);
    this.sec = new Uint16Array(n);
    this.price = new Int32Array(n);
    this.bidVol = new Uint32Array(n);
    this.askVol = new Uint32Array(n);
  }

  /** Starts a day. Days must be added oldest first. */
  startDay(day: number): void {
    if (this.currentDay !== null && day <= this.currentDay) {
      throw new RangeError(`days must increase: ${day} after ${this.currentDay}`);
    }
    this.finishDay();
    this.currentDay = day;
    this.nextSec = 0;
    this.secIndex.set(day, new Uint32Array(RTH_SECONDS + 1));
    this.last.set(day, new Int32Array(RTH_SECONDS));
  }

  /**
   * Adds one second of trading. `levels` must be in ascending price order with
   * no empty rows. Seconds must be added in order; skipped seconds are recorded
   * as having no trades and keep the previous last price.
   */
  addSecond(
    sec: number,
    lastPrice: Tick,
    levels: readonly { price: Tick; bidVol: number; askVol: number }[],
  ): void {
    const day = this.currentDay;
    if (day === null) throw new Error('call startDay() before addSecond()');
    if (!Number.isInteger(sec) || sec < this.nextSec || sec >= RTH_SECONDS) {
      throw new RangeError(`second ${sec} out of order or outside RTH`);
    }
    this.fillTo(sec);
    const index = this.secIndex.get(day) as Uint32Array;
    index[sec] = this.length;
    let previous = -Infinity;
    for (const level of levels) {
      if (level.price <= previous) throw new RangeError('levels must be in ascending price order');
      if (level.bidVol + level.askVol <= 0) throw new RangeError('rows must have volume');
      previous = level.price;
      this.grow();
      const i = this.length++;
      this.day[i] = day;
      this.sec[i] = sec;
      this.price[i] = level.price;
      this.bidVol[i] = level.bidVol;
      this.askVol[i] = level.askVol;
    }
    (this.last.get(day) as Int32Array)[sec] = lastPrice;
    this.nextSec = sec + 1;
  }

  build(): Tape {
    this.finishDay();
    this.currentDay = null;
    const n = this.length;
    return {
      length: n,
      day: this.day.slice(0, n),
      sec: this.sec.slice(0, n),
      price: this.price.slice(0, n),
      bidVol: this.bidVol.slice(0, n),
      askVol: this.askVol.slice(0, n),
      secIndex: this.secIndex,
      last: this.last,
    };
  }

  /** Records empty seconds up to (not including) `sec`. */
  private fillTo(sec: number): void {
    const day = this.currentDay as number;
    const index = this.secIndex.get(day) as Uint32Array;
    const last = this.last.get(day) as Int32Array;
    for (let s = this.nextSec; s < sec; s++) {
      index[s] = this.length;
      last[s] = s > 0 ? (last[s - 1] as number) : 0;
    }
  }

  private finishDay(): void {
    if (this.currentDay === null) return;
    this.fillTo(RTH_SECONDS);
    (this.secIndex.get(this.currentDay) as Uint32Array)[RTH_SECONDS] = this.length;
    this.nextSec = RTH_SECONDS;
  }

  private grow(): void {
    if (this.length < this.day.length) return;
    const n = this.day.length * 2;
    const copy = <T extends Int8Array | Uint16Array | Int32Array | Uint32Array>(
      to: T,
      from: T,
    ): T => {
      to.set(from);
      return to;
    };
    this.day = copy(new Int8Array(n), this.day);
    this.sec = copy(new Uint16Array(n), this.sec);
    this.price = copy(new Int32Array(n), this.price);
    this.bidVol = copy(new Uint32Array(n), this.bidVol);
    this.askVol = copy(new Uint32Array(n), this.askVol);
  }
}

/** FNV-1a over every value in the tape, as 8 hex digits. For determinism checks. */
export function tapeHash(tape: Tape): string {
  let h = 0x811c9dc5;
  const mix = (values: ArrayLike<number>) => {
    for (let i = 0; i < values.length; i++) {
      let v = (values[i] as number) | 0;
      for (let b = 0; b < 4; b++) {
        h = Math.imul(h ^ (v & 0xff), 0x01000193);
        v >>>= 8;
      }
    }
  };
  mix(tape.day);
  mix(tape.sec);
  mix(tape.price);
  mix(tape.bidVol);
  mix(tape.askVol);
  for (const day of [...tape.last.keys()].sort((a, b) => a - b)) {
    mix(tape.last.get(day) as Int32Array);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
