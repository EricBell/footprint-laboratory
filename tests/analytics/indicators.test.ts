import { describe, expect, it } from 'vitest';
import { ema, openingRange, vwapBySecond } from '../../src/analytics';
import { chartData } from '../../src/chart/data';
import { clockToSec, generateSession, getSymbolConfig } from '../../src/engine';

const session = generateSession(42, getSymbolConfig('SPY'), '2026-12-29');
const { tape } = session;

/** Today's tape rows up to second `sec`, read the slow way. */
function rows(sec: number) {
  const out: { price: number; volume: number }[] = [];
  for (let i = 0; i < tape.length; i++) {
    if (tape.day[i] !== 0 || (tape.sec[i] as number) > sec) continue;
    const volume = (tape.bidVol[i] as number) + (tape.askVol[i] as number);
    out.push({ price: tape.price[i] as number, volume });
  }
  return out;
}

describe('EMA', () => {
  it('matches a hand calculation', () => {
    // Period 3 weighs each new close by one half.
    expect(ema([10, 20, 30, 10], 3)).toEqual([10, 15, 22.5, 16.25]);
    expect(ema([], 9)).toEqual([]);
  });
});

describe('VWAP', () => {
  it('is Σ(price × volume) / Σvolume up to each second', () => {
    for (const sec of [0, 500, 7200]) {
      const seen = rows(sec);
      const volume = seen.reduce((n, r) => n + r.volume, 0);
      const amount = seen.reduce((n, r) => n + r.price * r.volume, 0);
      expect(vwapBySecond(tape, 0)[sec]).toBeCloseTo(amount / volume, 6);
    }
  });
});

describe('opening range', () => {
  const range = (sec: number, complete: boolean) => {
    const prices = rows(sec).map((r) => r.price);
    return { high: Math.max(...prices), low: Math.min(...prices), complete };
  };
  const end = clockToSec('09:45');

  it('forms until 09:45 and then stays that of 09:30:00 to 09:44:59', () => {
    expect(openingRange(tape, 0, -1)).toBeNull();
    expect(openingRange(tape, 0, 100)).toEqual(range(100, false));
    expect(openingRange(tape, 0, end - 1)).toEqual(range(end - 1, false));
    const fixed = range(end - 1, true);
    expect(openingRange(tape, 0, end)).toEqual(fixed);
    expect(openingRange(tape, 0, clockToSec('15:00'))).toEqual(fixed);
  });

  it('ends at the chosen time', () => {
    const end = clockToSec('10:00');
    const length = end; // the open is second 0
    expect(openingRange(tape, 0, end - 1, length)).toEqual(range(end - 1, false));
    expect(openingRange(tape, 0, clockToSec('12:00'), length)).toEqual(range(end - 1, true));
    const close = clockToSec('16:00');
    expect(openingRange(tape, 0, close - 2, close)).toEqual(range(close - 2, false));
    expect(openingRange(tape, 0, close - 1, close)).toEqual(range(close - 1, true));
  });
});

describe('indicators in the chart data', () => {
  const at = (sec: number) => chartData(session, 3, { day: 0, sec });

  it('has no VWAP or opening range before the start, and an EMA from the history', () => {
    const data = at(-1);
    expect(data.openingRange).toBeNull();
    expect(data.vwap.every((v) => v === null)).toBe(true);
    expect(data.ema).toHaveLength(data.bars.length);
  });

  it('moves the last points with the forming bar', () => {
    const data = at(clockToSec('10:01'));
    expect(data.vwap.at(-1)).toBe(vwapBySecond(tape, 0)[clockToSec('10:01')]);
    expect(data.vwap.at(-2)).toBe(vwapBySecond(tape, 0)[clockToSec('10:00') - 1]);
    expect(data.ema.at(-1)).toBe(
      ema(
        data.bars.map((b) => b.close),
        9,
      ).at(-1),
    );
  });
});
