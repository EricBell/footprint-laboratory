import { describe, expect, it } from 'vitest';
import { DEFAULT_FOOTPRINT_SETTINGS as settings } from '../../src/analytics';
import { cellsReadable, stripHeight, stripRows } from '../../src/chart/layout';

describe('layout', () => {
  it('draws cells only when a number fits', () => {
    expect(cellsReadable(96, 12)).toBe(true);
    expect(cellsReadable(70, 12)).toBe(false);
    expect(cellsReadable(96, 8)).toBe(false);
  });

  it('follows the CVD and Max/Min settings in the strip, and hides it when narrow', () => {
    expect(stripRows(settings)).toEqual(['Vol', 'Δ', 'Δ%', 'CVD', 'Max', 'Min']);
    expect(stripRows({ ...settings, cvdRow: false, minMaxRows: false })).toHaveLength(3);
    expect(stripHeight(96, settings)).toBeGreaterThan(0);
    expect(stripHeight(30, settings)).toBe(0);
  });
});
