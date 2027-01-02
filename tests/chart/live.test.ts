import { describe, expect, it } from 'vitest';
import { BarCache } from '../../src/analytics';
import { chartData } from '../../src/chart/data';
import { formatCountdown } from '../../src/chart/format';
import {
  clampViewport,
  followNewest,
  indexToX,
  initialViewport,
  keepNewest,
  pan,
} from '../../src/chart/viewport';
import { RTH_SECONDS, generateSession, getSymbolConfig } from '../../src/engine';

const session = generateSession(42, getSymbolConfig('SPY'), '2026-12-29');
const history = (5 * RTH_SECONDS) / 180;

describe('chart data during playback', () => {
  it('shows only the history before the start', () => {
    const data = chartData(session, 3, { day: 0, sec: -1 }, { countdown: true });
    expect(data.bars).toHaveLength(history);
    expect(data.bars.at(-1)?.day).toBe(-1);
    expect(data.countdown).toBeNull();
  });

  it('adds a forming bar at the first second and counts it down', () => {
    const data = chartData(session, 3, { day: 0, sec: 0 }, { countdown: true });
    expect(data.bars).toHaveLength(history + 1);
    expect(data.countdown).toBe('03:00');
  });

  it('gives the same bars second by second as all at once, also after a restart', () => {
    const cache = new BarCache(session.tape);
    const play = (to: number) => {
      for (let sec = 0; sec < to; sec++) chartData(session, 1, { day: 0, sec }, { cache });
      return chartData(session, 1, { day: 0, sec: to }, { cache });
    };
    const fresh = (sec: number) => chartData(session, 1, { day: 0, sec });
    expect(play(400).bars).toEqual(fresh(400).bars);
    expect(play(90).bars).toEqual(fresh(90).bars);
  });
});

describe('countdown', () => {
  it('counts down to the end of the bar', () => {
    expect(formatCountdown(60, 59)).toBe('00:01');
    expect(formatCountdown(180, 61)).toBe('01:59');
    expect(formatCountdown(300, 300)).toBe('05:00');
  });
});

describe('following the newest bar', () => {
  const plot = 1000;

  it('moves with new bars', () => {
    const view = initialViewport(100);
    expect(followNewest(view, 100, 103)).toEqual(initialViewport(103));
  });

  it('keeps a zoomed view that still shows the newest bar', () => {
    const view = { barWidth: 20, right: 110 };
    expect(keepNewest(view, 100)).toBe(view);
  });

  it('brings the newest bar back when a zoom pushed it off', () => {
    expect(keepNewest({ barWidth: 200, right: 98 }, 100).right).toBe(101.5);
  });

  it('is not undone by clamping when only a few bars fit', () => {
    const view = clampViewport({ barWidth: 200, right: 101.5 }, 100, 600);
    expect(indexToX(view, 100, 600)).toBeLessThanOrEqual(600);
  });

  it('leaves a panned view alone when not following', () => {
    const view = clampViewport(pan(initialViewport(100), 500), 101, plot);
    expect(view.right).toBeLessThan(100);
  });
});
