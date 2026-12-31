import { describe, expect, it } from 'vitest';
import {
  BarCache,
  findLevels,
  nearestLevels,
  swingTurns,
  type LevelBar,
} from '../../src/analytics';
import { chartData } from '../../src/chart/data';
import { clockToSec, generateSession, getSymbolConfig } from '../../src/engine';

/** One flat bar per price, so the path is exactly the list. */
const path = (...prices: number[]): LevelBar[] =>
  prices.map((p) => ({ open: p, high: p, low: p, close: p, volume: 100 }));
const prices = (bars: LevelBar[]) => swingTurns(bars, 10).map((t) => t.price);

describe('swing turns', () => {
  it('counts a turn once price has moved 10 ticks away', () => {
    expect(prices(path(100, 120, 111))).toEqual([]); // 9 ticks back: not yet
    expect(prices(path(100, 120, 110))).toEqual([120]);
    expect(prices(path(100, 120, 110, 125, 100))).toEqual([120, 110, 125]);
  });

  it('counts staying at a level as one turn', () => {
    expect(prices(path(100, 120, 119, 120, 118, 120, 105))).toEqual([120]);
  });

  it('does not count where price started', () => {
    expect(prices(path(100, 120))).toEqual([]);
    expect(prices(path(120, 100))).toEqual([]);
  });

  it('takes the low of a rising bar first', () => {
    const wide = { open: 105, high: 130, low: 100, close: 128, volume: 100 };
    expect(prices([...path(120), wide, ...path(110)])).toEqual([100, 130]);
  });
});

describe('levels', () => {
  const turns = (...list: number[]) => list.map((price) => ({ price, volume: 100 }));

  it('needs 3 hits, counting a near miss within 2 ticks', () => {
    expect(findLevels(turns(500, 501), 2)).toEqual([]);
    expect(findLevels(turns(500, 501, 502), 2)).toEqual([{ price: 501, hits: 3 }]);
    expect(findLevels(turns(500, 501, 503), 2)).toEqual([]);
  });

  it('does not chain neighbouring turns into a wide band', () => {
    const found = findLevels(turns(500, 501, 502, 503, 504, 505), 2);
    expect(found).toEqual([
      { price: 501, hits: 3 },
      { price: 504, hits: 3 },
    ]);
  });

  it('weighs the price by volume', () => {
    const uneven = [...turns(500, 500), { price: 502, volume: 600 }];
    expect(findLevels(uneven, 2)).toEqual([{ price: 502, hits: 3 }]);
  });

  it('shows 3 on each side of the last price, flipping as it crosses', () => {
    const levels = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ price: n * 100, hits: 3 }));
    const at = (last: number) => nearestLevels(levels, last).map((l) => `${l.side}${l.price}`);
    expect(at(450)).toEqual(['sup200', 'sup300', 'sup400', 'res500', 'res600', 'res700']);
    expect(at(500)).toContain('sup500');
    expect(at(50)).toEqual(['res100', 'res200', 'res300']);
  });
});

describe('levels in the chart data', () => {
  const session = generateSession(42, getSymbolConfig('SPY'), '2026-12-29');
  const at = (sec: number, cache?: BarCache) =>
    chartData(session, 3, { day: 0, sec }, { cache }).levels;

  it('exist before the start, from the history days', () => {
    expect(at(-1).length).toBeGreaterThan(0);
  });

  it('use nothing later than the revealed second', () => {
    const cache = new BarCache(session.tape);
    at(clockToSec('15:00'), cache);
    const early = clockToSec('10:00');
    // The same after having seen the afternoon as with a fresh start.
    expect(at(early, cache)).toEqual(at(early));
  });

  it('does not depend on the timeframe', () => {
    const sec = clockToSec('11:00');
    const five = chartData(session, 5, { day: 0, sec }).levels;
    expect(five).toEqual(at(sec));
  });
});
