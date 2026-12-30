import { describe, expect, it } from 'vitest';
import {
  BarCache,
  BarSeries,
  TICK_MULTIPLIERS,
  TIMEFRAMES,
  type Bar,
  type BarRow,
} from '../../src/analytics';
import { RTH_SECONDS, TapeBuilder, generateSession, getSymbolConfig } from '../../src/engine';

const { tape } = generateSession(42, getSymbolConfig('SPY'), '2026-12-29');
const END = { day: 0, sec: RTH_SECONDS - 1 };
const cache = new BarCache(tape);
const all = (tf: 1 | 3 | 5, mult: 1 | 2 | 4 | 5 | 10 | 20) => cache.get(tf, mult).buildClosed(END);

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Merges consecutive bars into one, independently of the builder. */
function merge(parts: Bar[]): Bar {
  const first = parts[0] as Bar;
  const levels = new Map<number, BarRow>();
  for (const row of parts.flatMap((p) => p.rows)) {
    const merged = levels.get(row.price) ?? { price: row.price, bidVol: 0, askVol: 0 };
    merged.bidVol += row.bidVol;
    merged.askVol += row.askVol;
    levels.set(row.price, merged);
  }
  const low = Math.min(...levels.keys());
  const high = Math.max(...levels.keys());
  const step = 2;
  const rows: BarRow[] = [];
  for (let price = low; price <= high; price += step) {
    rows.push(levels.get(price) ?? { price, bidVol: 0, askVol: 0 });
  }
  return {
    day: first.day,
    startSec: first.startSec,
    open: first.open,
    high: Math.max(...parts.map((p) => p.high)),
    low: Math.min(...parts.map((p) => p.low)),
    close: (parts.at(-1) as Bar).close,
    volume: sum(parts.map((p) => p.volume)),
    bidVol: sum(parts.map((p) => p.bidVol)),
    askVol: sum(parts.map((p) => p.askVol)),
    rows,
  };
}

describe('bars', () => {
  it('makes a 3min bar equal to the merge of its three 1min bars', () => {
    const ones = all(1, 2);
    const threes = all(3, 2);
    expect(threes).toHaveLength((6 * RTH_SECONDS) / 180);
    threes.forEach((bar, i) => expect(bar).toEqual(merge(ones.slice(i * 3, i * 3 + 3))));
  });

  it('keeps row volumes equal to bar volumes, and all of the tape', () => {
    const total = sum(Array.from(tape.bidVol)) + sum(Array.from(tape.askVol));
    for (const tf of TIMEFRAMES) {
      const bars = all(tf, 2);
      for (const bar of bars) {
        expect(sum(bar.rows.map((r) => r.bidVol))).toBe(bar.bidVol);
        expect(sum(bar.rows.map((r) => r.askVol))).toBe(bar.askVol);
        expect(bar.bidVol + bar.askVol).toBe(bar.volume);
      }
      expect(sum(bars.map((b) => b.volume))).toBe(total);
    }
  });

  it('regroups rows when the tick multiplier changes', () => {
    const fine = all(3, 1);
    for (const mult of TICK_MULTIPLIERS) {
      const bars = all(3, mult);
      expect(bars).toHaveLength(fine.length);
      bars.forEach((bar, i) => {
        const source = fine[i] as Bar;
        const { rows, ...rest } = bar;
        expect({ ...rest, rows: source.rows }).toEqual(source);
        rows.forEach((row, r) => {
          expect(row.price % mult).toBe(0);
          if (r > 0) expect(row.price - (rows[r - 1] as BarRow).price).toBe(mult);
          const inRow = source.rows.filter(
            (s) => s.price >= row.price && s.price < row.price + mult,
          );
          expect(row.bidVol).toBe(sum(inRow.map((s) => s.bidVol)));
          expect(row.askVol).toBe(sum(inRow.map((s) => s.askVol)));
        });
      });
    }
  });

  it('builds the forming bar step by step the same as all at once', () => {
    for (const tf of TIMEFRAMES) {
      const stepped = new BarSeries(tape, tf, 2);
      const whole = all(tf, 2).filter((b) => b.day === 0);
      for (let sec = 0; sec < 1800; sec++) {
        const bar = stepped.updateForming(sec);
        if (sec % 97 === 0) expect(bar).toEqual(new BarSeries(tape, tf, 2).updateForming(sec));
        if (sec % (tf * 60) === tf * 60 - 1)
          expect(bar).toEqual(whole[Math.floor(sec / (tf * 60))]);
      }
    }
  });

  it('copes with jumps and rewinds of the forming bar', () => {
    const series = new BarSeries(tape, 3, 2);
    const fresh = (sec: number) => new BarSeries(tape, 3, 2).updateForming(sec);
    for (const sec of [10, 150, 150, 40, 700, 5]) {
      expect(series.updateForming(sec)).toEqual(fresh(sec));
    }
  });

  it('closes a bar only at its last second, and can be asked for an earlier time', () => {
    const series = new BarSeries(tape, 3, 2);
    const history = (5 * RTH_SECONDS) / 180;
    expect(series.buildClosed({ day: 0, sec: 178 })).toHaveLength(history);
    expect(series.buildClosed({ day: 0, sec: 179 })).toHaveLength(history + 1);
    expect(series.buildClosed(END)).toEqual(all(3, 2));
    expect(series.buildClosed({ day: 0, sec: 178 })).toHaveLength(history);
  });

  it('caches by timeframe and tick multiplier', () => {
    expect(cache.get(3, 2)).toBe(cache.get(3, 2));
    expect(cache.get(3, 4)).not.toBe(cache.get(3, 2));
    expect(all(3, 2)[0]).toBe(all(3, 2)[0]);
  });

  it('handles empty seconds, empty bars and skipped levels', () => {
    const builder = new TapeBuilder();
    builder.startDay(0);
    builder.addSecond(5, 101, [{ price: 101, bidVol: 0, askVol: 10 }]);
    builder.addSecond(9, 107, [{ price: 107, bidVol: 20, askVol: 0 }]);
    builder.addSecond(130, 103, [{ price: 103, bidVol: 1, askVol: 2 }]);
    const series = new BarSeries(builder.build(), 1, 2);

    expect(series.updateForming(4)).toBeNull();
    const bars = series.buildClosed({ day: 0, sec: 179 });
    expect(bars.map((b) => b.startSec)).toEqual([0, 120]);
    expect(bars[0]).toMatchObject({ open: 101, high: 107, low: 101, close: 107, volume: 30 });
    expect(bars[0]?.rows).toEqual([
      { price: 100, bidVol: 0, askVol: 10 },
      { price: 102, bidVol: 0, askVol: 0 },
      { price: 104, bidVol: 0, askVol: 0 },
      { price: 106, bidVol: 20, askVol: 0 },
    ]);
  });
});
