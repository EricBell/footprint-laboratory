import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import {
  HISTORY_DAYS,
  RTH_SECONDS,
  generateSession,
  getSymbolConfig,
  tapeHash,
  type SessionData,
} from '../../src/engine';

const spy = getSymbolConfig('SPY');
const DATE = '2026-12-29';
const make = (seed: number, date = DATE) => generateSession(seed, spy, date);
const session = make(42);
const DAY_INDEXES = [-5, -4, -3, -2, -1, 0];

/** 3min bars of every day: total volume and high - low in ticks. */
function threeMinuteBars(s: SessionData) {
  const bars: { volume: number; range: number }[] = [];
  for (const index of s.tape.secIndex.values()) {
    for (let start = 0; start < RTH_SECONDS; start += 180) {
      let volume = 0;
      let high = -Infinity;
      let low = Infinity;
      for (let i = index[start] as number; i < (index[start + 180] as number); i++) {
        volume += (s.tape.bidVol[i] as number) + (s.tape.askVol[i] as number);
        high = Math.max(high, s.tape.price[i] as number);
        low = Math.min(low, s.tape.price[i] as number);
      }
      bars.push({ volume, range: high - low });
    }
  }
  return bars;
}

describe('determinism', () => {
  it('gives the same tape for the same seed', () => {
    expect(tapeHash(make(42).tape)).toBe(tapeHash(session.tape));
  });

  it('gives a different tape for a different seed', () => {
    expect(tapeHash(make(43).tape)).not.toBe(tapeHash(session.tape));
  });

  it('does not depend on the play date', () => {
    expect(tapeHash(make(42, '2027-03-15').tape)).toBe(tapeHash(session.tape));
  });

  // If this fails, saved sessions would replay differently: bump GENERATOR_VERSION.
  it('matches the pinned tape hash', () => {
    expect(tapeHash(session.tape)).toBe('01d42ea4');
  });
});

describe('invariants', () => {
  const { tape, days } = session;

  it('has 5 history days plus day 0, on weekdays', () => {
    expect(HISTORY_DAYS).toBe(5);
    expect(days.map((d) => d.dayIndex)).toEqual(DAY_INDEXES);
    expect(days.at(-1)?.date).toBe(DATE);
  });

  it('is sorted by day, second and price, with no empty rows', () => {
    for (let i = 0; i < tape.length; i++) {
      expect.soft((tape.bidVol[i] as number) + (tape.askVol[i] as number)).toBeGreaterThan(0);
      if (i === 0) continue;
      const a = [tape.day[i - 1], tape.sec[i - 1], tape.price[i - 1]];
      const b = [tape.day[i], tape.sec[i], tape.price[i]];
      const [d1, s1, p1] = a as [number, number, number];
      const [d2, s2, p2] = b as [number, number, number];
      const order = d1 - d2 || s1 - s2 || p1 - p2;
      if (order >= 0) throw new Error(`row ${i} out of order: ${a} then ${b}`);
    }
  });

  it('indexes every row, and every second trades at its last price', () => {
    let rows = 0;
    for (const day of days) {
      const index = tape.secIndex.get(day.dayIndex) as Uint32Array;
      const last = tape.last.get(day.dayIndex) as Int32Array;
      for (let sec = 0; sec < RTH_SECONDS; sec++) {
        let found = false;
        for (let i = index[sec] as number; i < (index[sec + 1] as number); i++) {
          rows++;
          if (tape.sec[i] !== sec || tape.day[i] !== day.dayIndex) throw new Error(`row ${i}`);
          if (tape.price[i] === last[sec]) found = true;
        }
        if (!found) throw new Error(`day ${day.dayIndex} second ${sec}: no trade at last price`);
      }
      expect(day.open).toBe(last[0]);
      expect(day.close).toBe(last[RTH_SECONDS - 1]);
    }
    expect(rows).toBe(tape.length);
  });

  it('opens each day near the previous close', () => {
    const limit = spy.startPrice / spy.tickSize; // ticks
    for (const seed of [1, 2, 3, 42]) {
      const s = make(seed);
      for (let i = 1; i < s.days.length; i++) {
        const gap = Math.abs((s.days[i]?.open ?? NaN) - (s.days[i - 1]?.close ?? NaN));
        expect(gap).toBeLessThan(limit * spy.dailyVolatility * 1.5);
      }
    }
  });
});

describe('performance', () => {
  // Timed only in CI: a busy desktop misses it, and Windows runners are slower.
  const timed = Boolean(process.env.CI) && process.platform === 'linux';
  it.runIf(timed)('generates all 6 days in under 2 s', () => {
    const start = performance.now();
    make(7);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

// Loose ranges for now; the full HANDOFF §5.2 checks arrive in chunk 16.
describe('rough calibration', () => {
  const bars = [1, 2, 3, 4, 5].flatMap((seed) => threeMinuteBars(make(seed)));
  const share = (test: (b: (typeof bars)[number]) => boolean) =>
    bars.filter(test).length / bars.length;

  it('has 3min volume mostly in the Figure 1 range', () => {
    expect(share((b) => b.volume >= 60_000 && b.volume <= 600_000)).toBeGreaterThan(0.75);
  });

  it('has 3min ranges mostly $0.10–$0.45', () => {
    expect(share((b) => b.range >= 10 && b.range <= 45)).toBeGreaterThan(0.8);
  });

  it('trades about avgDailyVolume a day', () => {
    const daily = threeMinuteBars(session).reduce((a, b) => a + b.volume, 0) / 6;
    expect(daily / spy.avgDailyVolume).toBeGreaterThan(0.85);
    expect(daily / spy.avgDailyVolume).toBeLessThan(1.15);
  });
});
