/**
 * Session clock (HANDOFF §7): market time derived from wall time.
 *
 *   marketSec = startSec + (now − wallStart − pausedMs) × speed / 1000
 *
 * Nothing is counted tick by tick, so a throttled tab or a sleeping PC loses no
 * time: the next reading is simply further on. There is no auto-pause.
 */
import { isRthSec } from '../engine';

/** Only real time for now; more values can be added here. */
export type Speed = 1;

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
  readonly speed: Speed;
  private readonly now: Now;
  private wallStart: number | null = null;
  private pausedAt: number | null = null;
  private pausedMs = 0;

  constructor({ startSec = 0, speed = 1, now = Date.now }: ClockOptions = {}) {
    if (!isRthSec(startSec)) throw new RangeError(`start second ${startSec} is outside RTH`);
    this.startSec = startSec;
    this.speed = speed;
    this.now = now;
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

  /** Market time in session seconds, with a fraction. It can run past the close. */
  marketSec(): number {
    if (this.wallStart === null) return this.startSec;
    const at = this.pausedAt ?? this.now();
    return this.startSec + ((at - this.wallStart - this.pausedMs) * this.speed) / 1000;
  }
}
