import { describe, expect, it } from 'vitest';
import { BarSeries, buildStrip, stripCell, type Bar, type BarRow } from '../../src/analytics';
import { RTH_SECONDS, generateSession, getSymbolConfig } from '../../src/engine';

const bar = (day: number, rows: [number, number][]): Bar => {
  const levels: BarRow[] = rows.map(([bidVol, askVol], i) => ({ price: 100 + i, bidVol, askVol }));
  const bidVol = levels.reduce((a, r) => a + r.bidVol, 0);
  const askVol = levels.reduce((a, r) => a + r.askVol, 0);
  return {
    day,
    startSec: 0,
    open: 100,
    high: 100 + rows.length - 1,
    low: 100,
    close: 100,
    volume: bidVol + askVol,
    bidVol,
    askVol,
    rows: levels,
  };
};

describe('strip', () => {
  it('computes volume, delta, delta ratio, max and min', () => {
    const cell = stripCell(
      bar(0, [
        [100, 400],
        [250, 50],
        [10, 30],
      ]),
    );
    expect(cell).toMatchObject({ volume: 840, delta: 120, cvd: 120, max: 300, min: -200 });
    expect(cell.deltaRatio).toBeCloseTo(120 / 840);
  });

  it('ignores untraded levels for max and min', () => {
    const cell = stripCell(
      bar(0, [
        [0, 5],
        [0, 0],
        [0, 9],
      ]),
    );
    expect(cell).toMatchObject({ max: 9, min: 5 });
  });

  it('runs CVD within a day and resets it at the next open', () => {
    const cells = buildStrip([bar(-1, [[0, 10]]), bar(-1, [[4, 0]]), bar(0, [[0, 3]])]);
    expect(cells.map((c) => c.cvd)).toEqual([10, 6, 3]);
  });

  it('keeps CVD equal to the running sum of delta on a generated session', () => {
    const { tape } = generateSession(7, getSymbolConfig('SPY'), '2026-12-29');
    const bars = new BarSeries(tape, 3, 2).buildClosed({ day: 0, sec: RTH_SECONDS - 1 });
    let day = NaN;
    let running = 0;
    buildStrip(bars).forEach((cell, i) => {
      if (cell.day !== day) running = 0;
      day = cell.day;
      const b = bars[i] as Bar;
      running += b.askVol - b.bidVol;
      expect(cell.cvd).toBe(running);
    });
  });
});
