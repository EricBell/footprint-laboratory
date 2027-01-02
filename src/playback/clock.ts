/**
 * Session clock (HANDOFF §7): market time derived from wall time.
 *
 *   marketSec = baseSec + (now − wallStart − pausedMs) × speed / 1000
 *
 * Nothing is counted tick by tick, so a throttled tab or a sleeping PC loses no
 * time: the next reading is simply further on. There is no auto-pause. A speed
 * change moves the reference point, so market time doesn't jump.
 */
import { isRthSec } from '../engine';

/** Market seconds per wall second. */
export const SPEEDS = [0.5, 1, 2, 5, 10, 30] as const;
export type Speed = (typeof SPEEDS)[number];

/** Wall time in milliseconds. */
export type Now = () => number;

export interface ClockOptions {
  /** Session second the clock starts at. 0 = 09:30:00. */
  startSec?: number;
  speed?: Speed;
  /**
   * Defaults to `Date.now`, which keeps running while the PC sleeps
   * (`performance.now` may not).
   */
  now?: Now;
}

export class SessionClock {
  readonly startSec: number;
  private rate: Speed;
  private readonly now: Now;
  /** Market time at `wallStart`. */
  private baseSec: number;
  private wallStart: number | null = null;
  private pausedAt: number | null = null;
  private pausedMs = 0;

  constructor({ startSec = 0, speed = 1, now = Date.now }: ClockOptions = {}) {
    if (!isRthSec(startSec)) throw new RangeError(`start second ${startSec} is outside RTH`);
    this.startSec = startSec;
    this.baseSec = startSec;
    this.rate = speed;
    this.now = now;
  }

  get speed(): Speed {
    return this.rate;
  }

  /** Market time carries on from where it is, also while paused. */
  setSpeed(speed: Speed): void {
    if (this.wallStart !== null) {
      this.baseSec = this.marketSec();
      this.wallStart = this.pausedAt ?? this.now();
      this.pausedMs = 0;
    }
    this.rate = speed;
  }

  get started(): boolean {
    return this.wallStart !== null;
  }

  get paused(): boolean {
    return this.pausedAt !== null;
  }

  start(): void {
    this.wallStart ??= this.now();
  }

  /** Holds market time still. Does nothing before `start` or when already paused. */
  pause(): void {
    if (this.started) this.pausedAt ??= this.now();
  }

  resume(): void {
    if (this.pausedAt === null) return;
    this.pausedMs += this.now() - this.pausedAt;
    this.pausedAt = null;
  }

  /** Pauses with market time at exactly `sec`, even if the clock has run past it. */
  holdAt(sec: number): void {
    if (this.wallStart === null) return;
    this.baseSec = sec;
    this.wallStart = this.now();
    this.pausedAt = this.wallStart;
    this.pausedMs = 0;
  }

  /** Market time in session seconds, with a fraction. It can run past the close. */
  marketSec(): number {
    if (this.wallStart === null) return this.baseSec;
    const at = this.pausedAt ?? this.now();
    return this.baseSec + ((at - this.wallStart - this.pausedMs) * this.rate) / 1000;
  }
}
