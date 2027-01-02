/**
 * Playback controller (HANDOFF §7): reveals the session one second at a time.
 *
 * About once a market second it reads the clock and hands every second in
 * `(lastT, T]` to its subscribers, in order and exactly once. At high speeds it
 * wakes less often and hands over several at once. After a gap (throttled tab,
 * sleeping PC) the missed seconds are all delivered, so orders will trigger in
 * the right order.
 */
import { RTH_LAST_SEC } from '../engine';
import { SessionClock, type ClockOptions, type Speed } from './clock';

/**
 * Subscribers run stage by stage in this order, whatever order they subscribed
 * in. Within a stage they run in subscription order.
 */
export const STAGES = ['bars', 'fills', 'drills', 'view'] as const;
export type Stage = (typeof STAGES)[number];

export interface Subscriber {
  /** Called for each revealed session second. All stages see one second before the next. */
  onSecond?: (sec: number) => void;
  /** Called once after a batch of new seconds, with the last one. For drills and redraws. */
  onTick?: (sec: number) => void;
  /** Called when playback starts, pauses, resumes or ends. */
  onState?: (state: PlaybackState) => void;
}

export type PlaybackState = 'idle' | 'running' | 'paused' | 'ended';

/** The part of `document` used to re-sync when the tab is shown again. */
export interface VisibilitySource {
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface ControllerOptions extends ClockOptions {
  /** The last session second to play; the close if not given. */
  endSec?: number;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Defaults to `document`, if there is one. */
  visibility?: VisibilitySource | null;
}

/** Wake just after a second boundary, so an early timer doesn't skip a beat. */
const TIMER_SLACK_MS = 5;
/** At most about 10 wakes, and so redraws, a second. */
const MIN_WAIT_MS = 95;

export class PlaybackController {
  private readonly clock: SessionClock;
  private readonly setTimer: (callback: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly visibility: VisibilitySource | null;
  private readonly subscribers = new Map<Stage, Set<Subscriber>>(
    STAGES.map((stage) => [stage, new Set<Subscriber>()]),
  );
  private timer: unknown = null;
  private current: PlaybackState = 'idle';
  private last: number;
  private delivering = false;
  private readonly endSec: number;

  constructor({
    setTimer = (callback, ms) => setTimeout(callback, ms),
    clearTimer = (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    visibility = typeof document === 'undefined' ? null : document,
    endSec = RTH_LAST_SEC,
    ...clock
  }: ControllerOptions = {}) {
    this.endSec = endSec;
    this.clock = new SessionClock(clock);
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.visibility = visibility;
    this.last = this.clock.startSec - 1;
  }

  get state(): PlaybackState {
    return this.current;
  }

  /** The last second delivered; `startSec − 1` before the start. */
  get lastSec(): number {
    return this.last;
  }

  get speed(): Speed {
    return this.clock.speed;
  }

  /** Delivers what has elapsed at the old speed, then carries on at the new one. */
  setSpeed(speed: Speed): void {
    this.sync();
    this.clock.setSpeed(speed);
    this.schedule();
  }

  /** Returns the function that unsubscribes. */
  subscribe(stage: Stage, subscriber: Subscriber): () => void {
    const set = this.subscribers.get(stage) as Set<Subscriber>;
    set.add(subscriber);
    return () => void set.delete(subscriber);
  }

  /** Starts the clock and delivers the first second at once. */
  start(): void {
    if (this.current !== 'idle') return;
    this.clock.start();
    this.setState('running');
    this.visibility?.addEventListener('visibilitychange', this.onVisibilityChange);
    this.sync();
  }

  /** Delivers what has already elapsed, then holds market time still. */
  pause(): void {
    this.sync();
    if (this.current !== 'running') return;
    this.clock.pause();
    this.cancelTimer();
    this.setState('paused');
  }

  /**
   * For a subscriber: pauses on the second being delivered. Later seconds that
   * are already due are held back, and play after `resume`.
   */
  hold(): void {
    if (this.current !== 'running' || !this.delivering) return;
    this.clock.holdAt(this.last);
    this.cancelTimer();
    this.setState('paused');
  }

  resume(): void {
    if (this.current !== 'paused') return;
    this.clock.resume();
    this.setState('running');
    this.sync();
  }

  /** Delivers what has already elapsed, then ends playback for good. */
  stop(): void {
    this.sync();
    this.end();
  }

  /** Delivers everything up to `sec` at once and pauses there. Only forward. */
  jumpTo(sec: number): void {
    this.sync();
    const target = Math.min(sec, this.endSec);
    if (this.current === 'idle' || this.current === 'ended' || this.delivering) return;
    if (target <= this.last) return;
    this.cancelTimer();
    this.clock.holdAt(target);
    this.current = 'running';
    this.deliver(target);
    if (this.last >= this.endSec) this.end();
    else if (this.state === 'running') this.setState('paused');
  }

  /** Catches up with the clock. Safe to call at any time. */
  sync(): void {
    // A subscriber calling back in must not deliver a second out of turn.
    if (this.current !== 'running' || this.delivering) return;
    const target = Math.min(this.endSec, Math.floor(this.clock.marketSec()));
    try {
      if (target > this.last) this.deliver(target);
    } finally {
      // Also after a subscriber throws, so one error doesn't freeze playback.
      if (this.last >= this.endSec) this.end();
      else this.schedule();
    }
  }

  private deliver(target: number): void {
    this.delivering = true;
    try {
      const from = this.last;
      // `hold` or `stop` from a subscriber ends the batch after the current second.
      while (this.last < target && this.state === 'running') {
        const sec = ++this.last;
        this.each((s) => s.onSecond?.(sec));
      }
      if (this.last > from) this.each((s) => s.onTick?.(this.last));
    } finally {
      this.delivering = false;
    }
  }

  private each(call: (subscriber: Subscriber) => void): void {
    for (const set of this.subscribers.values()) set.forEach(call);
  }

  private schedule(): void {
    this.cancelTimer();
    // `pause` or `stop` from a subscriber leaves no timer behind.
    if (this.current !== 'running') return;
    const sec = this.clock.marketSec();
    const ms = ((Math.floor(sec) + 1 - sec) * 1000) / this.clock.speed;
    const wait = Math.max(MIN_WAIT_MS, Math.ceil(ms)) + TIMER_SLACK_MS;
    this.timer = this.setTimer(() => this.sync(), wait);
  }

  private cancelTimer(): void {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
  }

  private end(): void {
    if (this.current === 'ended') return;
    this.cancelTimer();
    this.visibility?.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.setState('ended');
  }

  private setState(state: PlaybackState): void {
    this.current = state;
    this.each((s) => s.onState?.(state));
  }

  private readonly onVisibilityChange = (): void => this.sync();
}
