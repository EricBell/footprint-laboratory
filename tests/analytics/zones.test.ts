import { describe, expect, it } from 'vitest';
import { findZones, nearestZones, type ZoneBar } from '../../src/analytics';

const settings = { tolerance: 2, wickMin: 5, widthMin: 5, widthMax: 50, minHits: 4 };
/** A candle with an upper wick from its body top to `high`. */
const up = (high: number, bodyTop: number): ZoneBar => ({
  open: bodyTop - 4,
  high,
  low: bodyTop - 4,
  close: bodyTop,
});
const down = (low: number, bodyBottom: number): ZoneBar => ({
  open: bodyBottom + 4,
  high: bodyBottom + 4,
  low,
  close: bodyBottom,
});

describe('support and resistance zones', () => {
  it('runs from the wick tips down to the median body top', () => {
    const bars = [up(1000, 992), up(1000, 990), up(1000, 988), up(1000, 960)];
    expect(findZones(bars, settings)).toEqual([{ low: 989, high: 1000, line: 1000, hits: 4 }]);
  });

  it('puts the touch line where most wicks end', () => {
    const bars = [up(999, 990), up(999, 990), up(999, 990), up(1001, 990)];
    expect(findZones(bars, settings)[0]?.line).toBe(999);
  });

  it('mirrors for support', () => {
    const bars = [down(500, 512), down(500, 510), down(500, 508), down(501, 510)];
    expect(findZones(bars, settings)).toEqual([{ low: 500, high: 510, line: 500, hits: 4 }]);
  });

  it('needs enough touches, with real wicks', () => {
    expect(findZones([up(1000, 990), up(1000, 990), up(1000, 990)], settings)).toEqual([]);
    const short = Array.from({ length: 6 }, () => up(1000, 996));
    expect(findZones(short, settings)).toEqual([]);
  });

  it('keeps the width within the limits, from the touch line', () => {
    const four = (bar: ZoneBar) => [bar, bar, bar, bar];
    expect(findZones(four(up(1000, 900)), settings)[0]).toMatchObject({ low: 950, high: 1000 });
    expect(findZones(four(up(1000, 995)), { ...settings, widthMin: 8 })[0]).toMatchObject({
      low: 992,
      high: 1000,
    });
  });

  it('merges overlapping zones into the stronger one', () => {
    const bars = [
      ...Array.from({ length: 5 }, () => up(1000, 990)),
      ...Array.from({ length: 4 }, () => up(1006, 996)),
    ];
    expect(findZones(bars, settings)).toEqual([{ low: 990, high: 1000, line: 1000, hits: 9 }]);
  });

  it('shows the nearest three on each side', () => {
    const zones = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
      low: n * 100,
      high: n * 100 + 10,
      line: n * 100,
      hits: 4,
    }));
    expect(nearestZones(zones, 450).map((z) => [z.side, z.low])).toEqual([
      ['sup', 200],
      ['sup', 300],
      ['sup', 400],
      ['res', 500],
      ['res', 600],
      ['res', 700],
    ]);
  });
});
