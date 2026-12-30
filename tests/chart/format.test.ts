import { describe, expect, it } from 'vitest';
import { formatDelta, formatVolume } from '../../src/chart/format';

describe('formatVolume', () => {
  it.each([
    [0, '-'],
    [36, '36'],
    [336, '336'],
    [999, '999'],
    [1000, '1.0K'],
    [4500, '4.5K'],
    [130_000, '130.0K'],
    [999_949, '999.9K'],
    [999_950, '1.0M'],
    [1_100_000, '1.1M'],
    [-2800, '-2.8K'],
    [-636, '-636'],
  ])('formats %i as %s', (shares, text) => {
    expect(formatVolume(shares)).toBe(text);
  });
});

describe('formatDelta', () => {
  it.each([
    [0, '0'],
    [636, '+636'],
    [147_400, '+147.4K'],
    [-12_300, '-12.3K'],
  ])('formats %i as %s', (shares, text) => {
    expect(formatDelta(shares)).toBe(text);
  });
});
