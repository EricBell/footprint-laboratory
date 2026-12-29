import { describe, expect, it } from 'vitest';
import { formatPrice, isOnTickGrid, tickDecimals, toDollars, toTicks } from '../../src/engine';

describe('tick ⇄ dollar', () => {
  it('finds tick decimals', () => {
    expect(tickDecimals(0.01)).toBe(2);
    expect(tickDecimals(0.25)).toBe(2);
    expect(tickDecimals(0.005)).toBe(3);
    expect(tickDecimals(1)).toBe(0);
    expect(() => tickDecimals(0)).toThrow(RangeError);
  });

  it('converts SPY prices without float drift', () => {
    expect(toTicks(738.5, 0.01)).toBe(73850);
    expect(toTicks(738.29, 0.01)).toBe(73829); // 738.29 / 0.01 = 73828.99999…
    expect(toDollars(73829, 0.01)).toBe(738.29);
    expect(formatPrice(73850, 0.01)).toBe('738.50');
    expect(formatPrice(73769, 0.01)).toBe('737.69');
  });

  it('round-trips a range of prices', () => {
    for (let t = 70000; t < 76000; t++) expect(toTicks(toDollars(t, 0.01), 0.01)).toBe(t);
  });

  it('checks the tick grid', () => {
    expect(isOnTickGrid(738.5, 0.01)).toBe(true);
    expect(isOnTickGrid(738.505, 0.01)).toBe(false);
  });
});
