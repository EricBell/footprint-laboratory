import { describe, expect, it } from 'vitest';
import {
  MAX_SPAN_TICKS,
  MIN_SPAN_TICKS,
  MIN_TODAY_SPAN_TICKS,
  autoFitRange,
  fitRange,
  shiftRange,
  stretchRange,
} from '../../src/chart/priceRange';

const range = { low: 100, high: 200 };
const span = (r: { low: number; high: number }) => r.high - r.low;

describe('price range', () => {
  const bars = [
    { low: 90, high: 120 },
    { low: 110, high: 150 },
    { low: 50, high: 60 },
  ];

  it('fits the given bars only', () => {
    expect(fitRange(bars, 0, 2)).toEqual({ low: 90, high: 150 });
    expect(fitRange(bars, 1, 1)).toBeNull();
    expect(fitRange([{ low: 5, high: 5 }], 0, 1)).toEqual({ low: 5, high: 6 });
  });

  it("fits today's bars alone while any are on screen", () => {
    const days = [
      { day: -1, low: 10, high: 20 },
      { day: 0, low: 200, high: 250 },
      { day: 0, low: 240, high: 290 },
    ];
    expect(autoFitRange(days, 0, 3)).toEqual({ low: 200, high: 290 });
    expect(autoFitRange(days, 0, 1)).toEqual({ low: 10, high: 20 });
    expect(autoFitRange(days, 1, 1)).toBeNull();
  });

  it('does not blow up a young day with a tiny range', () => {
    const range = autoFitRange([{ day: 0, low: 100, high: 102 }], 0, 1);
    expect(range).toEqual({
      low: 101 - MIN_TODAY_SPAN_TICKS / 2,
      high: 101 + MIN_TODAY_SPAN_TICKS / 2,
    });
  });

  it('stretches around the middle price', () => {
    const wider = stretchRange(range, 50);
    expect(span(wider)).toBeGreaterThan(100);
    expect((wider.low + wider.high) / 2).toBe(150);
    expect(span(stretchRange(range, -50))).toBeLessThan(100);
    expect(span(stretchRange(wider, -50))).toBeCloseTo(100);
  });

  it('limits the span', () => {
    expect(span(stretchRange(range, -10_000))).toBe(MIN_SPAN_TICKS);
    expect(span(stretchRange(range, 10_000))).toBe(MAX_SPAN_TICKS);
  });

  it('moves with the pointer', () => {
    expect(shiftRange(range, 30, 300)).toEqual({ low: 110, high: 210 });
    expect(shiftRange(range, -30, 300)).toEqual({ low: 90, high: 190 });
  });
});
