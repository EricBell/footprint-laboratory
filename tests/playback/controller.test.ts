import { describe, expect, it } from 'vitest';
import { RTH_LAST_SEC } from '../../src/engine';
import { PlaybackController, type ControllerOptions, type Stage } from '../../src/playback';

/** Fake wall clock, timer and document. */
function rig(options: ControllerOptions = {}) {
  let ms = 1_000_000;
  let timer: { at: number; callback: () => void } | null = null;
  const listeners = new Set<() => void>();
  const controller = new PlaybackController({
    now: () => ms,
    setTimer: (callback, delay) => (timer = { at: ms + delay, callback }),
    clearTimer: (handle) => {
      if (handle === timer) timer = null;
    },
    visibility: {
      addEventListener: (_type, listener) => void listeners.add(listener),
      removeEventListener: (_type, listener) => void listeners.delete(listener),
    },
    ...options,
  });
  const seconds: number[] = [];
  controller.subscribe('bars', { onSecond: (sec) => seconds.push(sec) });
  return {
    controller,
    seconds,
    listeners,
    pendingTimer: () => timer !== null,
    /** The wall clock moves, but no timer fires: a throttled tab or a sleeping PC. */
    jump: (by: number) => void (ms += by),
    showTab: () => listeners.forEach((listener) => listener()),
    /** Time passes and timers fire when due. */
    run(by: number) {
      const end = ms + by;
      while (timer && timer.at <= end) {
        const { at, callback } = timer;
        timer = null;
        ms = at;
        callback();
      }
      ms = end;
    },
  };
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe('PlaybackController', () => {
  it('delivers the first second at once, then one a second', () => {
    const { controller, seconds, run } = rig();
    expect(seconds).toEqual([]);
    controller.start();
    expect(seconds).toEqual([0]);
    run(10_500);
    expect(seconds).toEqual(range(0, 10));
  });

  it('delivers every second once across speed changes', () => {
    const { controller, seconds, run } = rig();
    let redraws = 0;
    controller.subscribe('view', { onTick: () => redraws++ });
    controller.start();
    run(3000);
    controller.setSpeed(30);
    expect(seconds).toEqual(range(0, 3));
    redraws = 0;
    run(1000);
    expect(redraws).toBeLessThanOrEqual(11);
    expect(seconds.at(-1)).toBeGreaterThanOrEqual(30);
    controller.setSpeed(0.5);
    const at = seconds.length;
    run(4100);
    expect(seconds.length - at).toBeLessThanOrEqual(3);
    expect(seconds).toEqual(range(0, seconds.length - 1));
  });

  it('delivers nothing while paused and carries on after resume', () => {
    const { controller, seconds, run, showTab, pendingTimer } = rig();
    controller.start();
    run(5500);
    controller.pause();
    expect(controller.state).toBe('paused');
    expect(pendingTimer()).toBe(false);
    run(600_000);
    showTab();
    expect(seconds).toEqual(range(0, 5));
    controller.resume();
    run(1000);
    expect(seconds).toEqual(range(0, 6));
  });

  it('delivers a 10-minute jump as 600 seconds, in order, exactly once', () => {
    const { controller, seconds, jump, showTab, run } = rig();
    controller.start();
    jump(600_000);
    showTab();
    expect(seconds).toEqual(range(0, 600));
    showTab();
    run(999);
    expect(seconds).toEqual(range(0, 600));
    run(10);
    expect(seconds).toEqual(range(0, 601));
  });

  it('runs subscribers by stage, then subscription order', () => {
    const { controller, jump, showTab } = rig();
    const calls: string[] = [];
    const add = (stage: Stage, name: string) =>
      controller.subscribe(stage, {
        onSecond: (sec) => calls.push(`${name}${sec}`),
        onTick: (sec) => calls.push(`${name}-tick${sec}`),
      });
    add('view', 'view');
    add('drills', 'drills');
    add('fills', 'fills');
    add('bars', 'barsA');
    add('bars', 'barsB');
    controller.start();
    calls.length = 0;
    jump(2000);
    showTab();
    const order = ['barsA', 'barsB', 'fills', 'drills', 'view'];
    expect(calls).toEqual([
      ...order.map((n) => `${n}1`),
      ...order.map((n) => `${n}2`),
      ...order.map((n) => `${n}-tick2`),
    ]);
  });

  it('stops calling an unsubscribed subscriber', () => {
    const { controller, run } = rig();
    const got: number[] = [];
    const off = controller.subscribe('view', { onSecond: (sec) => got.push(sec) });
    controller.start();
    off();
    run(3000);
    expect(got).toEqual([0]);
  });

  it('starts from a later second without delivering the earlier ones', () => {
    const { controller, seconds, run } = rig({ startSec: 100 });
    expect(controller.lastSec).toBe(99);
    controller.start();
    run(2500);
    expect(seconds).toEqual([100, 101, 102]);
  });

  it('ends at the last second of the session', () => {
    const { controller, seconds, jump, showTab, listeners, pendingTimer } = rig({
      startSec: RTH_LAST_SEC - 2,
    });
    controller.start();
    jump(3_600_000);
    showTab();
    expect(seconds).toEqual(range(RTH_LAST_SEC - 2, RTH_LAST_SEC));
    expect(controller.state).toBe('ended');
    expect(pendingTimer()).toBe(false);
    expect(listeners.size).toBe(0);
  });

  it('delivers the elapsed seconds on stop and nothing afterwards', () => {
    const { controller, seconds, jump, run, pendingTimer } = rig();
    controller.start();
    jump(3000);
    controller.stop();
    expect(seconds).toEqual(range(0, 3));
    expect(controller.state).toBe('ended');
    controller.start();
    controller.resume();
    run(5000);
    expect(seconds).toEqual(range(0, 3));
    expect(pendingTimer()).toBe(false);
  });

  it('ends a catch-up where a subscriber stops it', () => {
    const { controller, seconds, jump, showTab } = rig();
    controller.subscribe('fills', {
      onSecond: (sec) => {
        controller.sync(); // re-entry must not deliver out of turn
        if (sec === 4) controller.stop();
      },
    });
    controller.start();
    jump(60_000);
    showTab();
    expect(seconds).toEqual(range(0, 4));
  });

  it('keeps playing after a subscriber throws', () => {
    const { controller, seconds, run, jump, showTab } = rig();
    controller.subscribe('view', {
      onSecond: (sec) => {
        if (sec === 1) throw new Error('boom');
      },
    });
    controller.start();
    jump(1000);
    expect(showTab).toThrow('boom');
    run(2100);
    expect(seconds).toEqual(range(0, 3));
  });

  it('reports each state change once', () => {
    const { controller, jump, showTab } = rig({ startSec: RTH_LAST_SEC - 5 });
    const states: string[] = [];
    controller.subscribe('view', { onState: (state) => states.push(state) });
    controller.start();
    controller.pause();
    controller.resume();
    jump(60_000);
    showTab();
    controller.stop();
    expect(states).toEqual(['running', 'paused', 'running', 'ended']);
  });
});
