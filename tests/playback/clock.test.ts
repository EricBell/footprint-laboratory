import { describe, expect, it } from 'vitest';
import { SessionClock } from '../../src/playback';

function fakeTime(at = 1_000_000) {
  const time = { ms: at, now: () => time.ms };
  return time;
}

describe('SessionClock', () => {
  it('stays at the start second until started', () => {
    const time = fakeTime();
    const clock = new SessionClock({ startSec: 60, now: time.now });
    time.ms += 5000;
    expect(clock.marketSec()).toBe(60);
  });

  it('follows wall time from the start second', () => {
    const time = fakeTime();
    const clock = new SessionClock({ startSec: 60, now: time.now });
    clock.start();
    time.ms += 2500;
    expect(clock.marketSec()).toBe(62.5);
  });

  it('holds market time still while paused', () => {
    const time = fakeTime();
    const clock = new SessionClock({ now: time.now });
    clock.start();
    time.ms += 10_000;
    clock.pause();
    time.ms += 60_000;
    clock.pause(); // a second pause must not move the pause point
    expect(clock.marketSec()).toBe(10);
    clock.resume();
    expect(clock.marketSec()).toBe(10);
    time.ms += 1000;
    expect(clock.marketSec()).toBe(11);
  });

  it('rejects a start outside RTH', () => {
    expect(() => new SessionClock({ startSec: -1 })).toThrow(RangeError);
  });
});
