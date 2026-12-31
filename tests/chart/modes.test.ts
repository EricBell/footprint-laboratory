import { describe, expect, it } from 'vitest';
import { BarCache, DEFAULT_FOOTPRINT_SETTINGS } from '../../src/analytics';
import { chartData } from '../../src/chart/data';
import { autoTickMult } from '../../src/chart/layout';
import { placeZones } from '../../src/chart/zones';
import { clockToSec, generateSession, getSymbolConfig } from '../../src/engine';

describe('Auto tick multiplier', () => {
  it('picks the smallest rows that stay readable', () => {
    expect(autoTickMult(14, 2)).toBe(2); // 28 px; 1 tick would be only 14 px
    expect(autoTickMult(5, 1)).toBe(4);
    expect(autoTickMult(0.1, 2)).toBe(20); // nothing fits: the coarsest
  });

  it('holds on between 12 and 15 px, so it does not flicker', () => {
    expect(autoTickMult(6.1, 2)).toBe(2); // 12.2 px: kept
    expect(autoTickMult(5.9, 2)).toBe(4); // 11.8 px: coarser
    expect(autoTickMult(7, 4)).toBe(4); // 2 ticks would be 14 px: not yet
    expect(autoTickMult(7.5, 4)).toBe(2); // 15 px: finer
  });

  it('settles after one change', () => {
    for (let height = 0.2; height < 30; height += 0.1) {
      for (const current of [1, 2, 4, 5, 10, 20] as const) {
        const next = autoTickMult(height, current);
        expect(autoTickMult(height, next)).toBe(next);
      }
    }
  });
});

describe('placed zones', () => {
  const session = generateSession(42, getSymbolConfig('SPY'), '2026-12-29');
  const settings = { ...DEFAULT_FOOTPRINT_SETTINGS, imbalanceRatio: 1.5, minStackedLevels: 2 };
  const cache = new BarCache(session.tape);
  const at = (sec: number) => chartData(session, 3, { day: 0, sec }, { cache });

  it('knows whether the last bar is still forming', () => {
    expect(at(clockToSec('10:01')).forming).toBe(true);
    expect(at(clockToSec('10:02:59')).forming).toBe(false);
    expect(at(-1).forming).toBe(false);
  });

  it('places each zone on its bars', () => {
    const data = at(clockToSec('11:00'));
    const zones = placeZones(data, settings);
    expect(zones.length).toBeGreaterThan(0);
    for (const zone of zones) {
      const made = data.bars[zone.from];
      expect(made && zone.low >= made.low - data.tickMult).toBe(true);
      if (zone.to !== null) expect(zone.to).toBeGreaterThan(zone.from);
    }
    expect(placeZones(data, { ...settings, stackedZones: false })).toEqual([]);
  });

  it('flags only the zones of the forming bar', () => {
    let seen = false;
    for (let sec = 0; sec < 1800; sec += 7) {
      const data = at(sec);
      for (const zone of placeZones(data, settings)) {
        expect(zone.forming).toBe(data.forming && zone.from === data.bars.length - 1);
        seen ||= zone.forming;
      }
    }
    expect(seen).toBe(true);
  }, 30_000);
});
