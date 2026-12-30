import { describe, expect, it } from 'vitest';
import { chartData } from '../../src/chart/data';
import { priceLabels, priceToY, timeLabels, yToPrice } from '../../src/chart/scales';
import {
  barAt,
  clampViewport,
  toNewest,
  indexToX,
  initialViewport,
  pan,
  resetBarWidth,
  stretchTime,
  visibleRange,
  xToIndex,
  zoomAt,
} from '../../src/chart/viewport';
import { RTH_SECONDS, clockToSec, generateSession, getSymbolConfig } from '../../src/engine';

describe('viewport', () => {
  const view = { barWidth: 10, right: 100 };

  it('maps indexes to pixels and back', () => {
    expect(indexToX(view, 100, 800)).toBe(800);
    expect(indexToX(view, 90, 800)).toBe(700);
    expect(xToIndex(view, 700, 800)).toBe(90);
  });

  it('pans toward earlier bars when dragged right', () => {
    expect(pan(view, 50).right).toBe(95);
  });

  it('keeps the bar under the pointer while zooming', () => {
    const zoomed = zoomAt(view, 2, 300, 800);
    expect(zoomed.barWidth).toBe(20);
    expect(xToIndex(zoomed, 300, 800)).toBeCloseTo(xToIndex(view, 300, 800));
  });

  it('stretches time around the middle of the plot', () => {
    const wider = stretchTime(view, 100, 800);
    expect(wider.barWidth).toBeGreaterThan(10);
    expect(xToIndex(wider, 400, 800)).toBeCloseTo(xToIndex(view, 400, 800));
    expect(stretchTime(view, -100, 800).barWidth).toBeLessThan(10);
    expect(stretchTime(wider, -100, 800).barWidth).toBeCloseTo(10);
    expect(stretchTime(view, 10_000, 800).barWidth).toBe(200);
  });

  it('restores the default bar width, keeping the middle', () => {
    const reset = resetBarWidth({ barWidth: 40, right: 100 }, 800);
    expect(reset.barWidth).toBe(96);
    expect(xToIndex(reset, 400, 800)).toBeCloseTo(90);
  });

  it('finds the bar under the pointer', () => {
    expect(barAt(view, 705, 100, 800)).toBe(90);
    expect(barAt(view, 800, 100, 800)).toBeNull();
    expect(barAt({ barWidth: 10, right: 120 }, 700, 100, 800)).toBeNull();
  });

  it('returns to the newest bars without changing the width', () => {
    expect(toNewest({ barWidth: 40, right: 10 }, 100)).toEqual({ barWidth: 40, right: 100.5 });
  });

  it('keeps a few bars on screen', () => {
    expect(clampViewport({ barWidth: 10, right: -500 }, 100, 800).right).toBe(5);
    expect(clampViewport({ barWidth: 10, right: 5000 }, 100, 800).right).toBe(175);
  });

  it('starts at the newest bars', () => {
    expect(visibleRange(initialViewport(1000), 1000, 800)).toEqual([992, 1000]);
  });
});

describe('price scale', () => {
  const scale = { low: 73_800, high: 73_900, top: 0, bottom: 500 };

  it('maps prices to pixels and back', () => {
    expect(priceToY(scale, 73_800)).toBe(500);
    expect(priceToY(scale, 73_900)).toBe(0);
    expect(yToPrice(scale, 250)).toBe(73_850);
  });

  it('labels round prices with at least the minimum gap', () => {
    expect(priceLabels(scale, 0, 500, 40)).toEqual([
      73_800, 73_810, 73_820, 73_830, 73_840, 73_850, 73_860, 73_870, 73_880, 73_890, 73_900,
    ]);
    expect(priceLabels(scale, 0, 500, 90)).toEqual([
      73_800, 73_820, 73_840, 73_860, 73_880, 73_900,
    ]);
  });
});

describe('chart data and time labels', () => {
  const session = generateSession(42, getSymbolConfig('SPY'), '2026-12-29');
  const history = (5 * RTH_SECONDS) / 180;
  const at = (clock: string) => chartData(session, 3, { day: 0, sec: clockToSec(clock) });

  it('holds the history, day 0 up to now, and the forming bar once', () => {
    const data = at('14:29:13');
    expect(data.bars).toHaveLength(history + 100);
    expect(data.bars.at(-1)?.startSec).toBe(clockToSec('14:27'));
    expect(at('14:29:59').bars).toHaveLength(history + 100);
  });

  it('labels every bar time when there is room, at any timeframe', () => {
    for (const tf of [1, 3, 5] as const) {
      const data = chartData(session, tf, { day: 0, sec: clockToSec('11:00') });
      const n = data.bars.length;
      const labels = timeLabels(data.bars, n - 4, n, 100, data.dates, 64, tf);
      expect(labels).toHaveLength(4);
    }
  });

  it('labels each day with its date, and times between', () => {
    const { bars, dates } = at('14:29:13');
    const labels = timeLabels(bars, history - 40, history + 40, 12, dates, 64, 3);
    expect(labels.find((l) => l.day)).toEqual({ index: history, text: 'Tue 29', day: true });
    expect(labels.filter((l) => !l.day).map((l) => l.text)).toContain('10:00');
    labels.slice(1).forEach((l, i) => {
      expect((l.index - (labels[i]?.index ?? 0)) * 12).toBeGreaterThanOrEqual(64);
    });
  });
});
