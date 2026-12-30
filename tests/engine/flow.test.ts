import { describe, expect, it } from 'vitest';
import {
  BarSeries,
  DEFAULT_FOOTPRINT_SETTINGS,
  footprintMarks,
  type Bar,
} from '../../src/analytics';
import { RTH_SECONDS, generateSession, getSymbolConfig } from '../../src/engine';

// Bid/ask balance of 3min ×2 candles, all days of 20 seeds (issue #17).
describe('aggressor split', () => {
  const spy = getSymbolConfig('SPY');
  const bars: Bar[] = [];
  for (let seed = 1; seed <= 20; seed++) {
    const { tape } = generateSession(seed, spy, '2026-12-29');
    bars.push(...new BarSeries(tape, 3, 2).buildClosed({ day: 0, sec: RTH_SECONDS - 1 }));
  }
  const delta = (b: Bar) => b.askVol - b.bidVol;
  const sizes = bars.map((b) => Math.abs(delta(b)) / b.volume).sort((a, b) => a - b);
  const share = (n: number, of: number) => n / of;

  it('has a median Δ% of 8-20%', () => {
    const median = sizes[sizes.length >> 1] as number;
    expect(median).toBeGreaterThan(0.08);
    expect(median).toBeLessThan(0.2);
  });

  it('is often over 10% and rarely over 50%', () => {
    expect(share(sizes.filter((x) => x > 0.1).length, sizes.length)).toBeGreaterThan(0.35);
    expect(share(sizes.filter((x) => x > 0.5).length, sizes.length)).toBeLessThan(0.05);
  });

  it('mostly, but not always, has delta in the candle direction', () => {
    const moved = bars.filter((b) => b.close !== b.open);
    const same = moved.filter((b) => Math.sign(delta(b)) === Math.sign(b.close - b.open));
    expect(share(same.length, moved.length)).toBeGreaterThan(0.6);
    expect(share(same.length, moved.length)).toBeLessThan(0.85);
  });

  it('tags EXH on 8-20% and UA on 70-95% of highs and lows (issue #23)', () => {
    let exhausted = 0;
    let unfinished = 0;
    for (const bar of bars) {
      const marks = footprintMarks(bar, DEFAULT_FOOTPRINT_SETTINGS);
      exhausted += Number(marks.exhaustionHigh) + Number(marks.exhaustionLow);
      unfinished += Number(marks.unfinishedHigh) + Number(marks.unfinishedLow);
    }
    const extremes = 2 * bars.length;
    expect(share(exhausted, extremes)).toBeGreaterThan(0.08);
    expect(share(exhausted, extremes)).toBeLessThan(0.2);
    expect(share(unfinished, extremes)).toBeGreaterThan(0.7);
    expect(share(unfinished, extremes)).toBeLessThan(0.95);
  });

  // 5,385,490,771 shares is what generator 0.2.0 made for these 20 seeds.
  it('keeps total volume within 2% of generator 0.2.0', () => {
    const total = bars.reduce((sum, b) => sum + b.volume, 0);
    expect(Math.abs(total / 5_385_490_771 - 1)).toBeLessThan(0.02);
  });

  it('gives a 3x diagonal imbalance on 5-20% of rows', () => {
    let rows = 0;
    let buy = 0;
    let sell = 0;
    for (const bar of bars) {
      for (const row of footprintMarks(bar, DEFAULT_FOOTPRINT_SETTINGS).rows) {
        rows++;
        if (row.buyImbalance) buy++;
        if (row.sellImbalance) sell++;
      }
    }
    for (const side of [buy, sell]) {
      expect(share(side, rows)).toBeGreaterThan(0.05);
      expect(share(side, rows)).toBeLessThan(0.2);
    }
  });
});
