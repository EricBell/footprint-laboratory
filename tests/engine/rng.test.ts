import { describe, expect, it } from 'vitest';
import { MAX_SEED, isValidSeed, seedFromString, substream, type Rng } from '../../src/engine';

const take = (rng: Rng, n: number) => Array.from({ length: n }, () => rng.uint32());

describe('substream', () => {
  it('gives the same sequence for the same seed and name', () => {
    expect(take(substream(42, 'price'), 1000)).toEqual(take(substream(42, 'price'), 1000));
  });

  it('gives different sequences for different names', () => {
    const names = ['price', 'flow', 'l3', 'events', 'price/day-1', 'price/day0'];
    const firsts = names.map((n) => take(substream(42, n), 4).join(','));
    expect(new Set(firsts).size).toBe(names.length);
  });

  it('gives different sequences for neighbouring seeds', () => {
    const firsts = [0, 1, 2, 3, MAX_SEED].map((s) => take(substream(s, 'price'), 4).join(','));
    expect(new Set(firsts).size).toBe(5);
  });

  it('is not shifted by draws on another stream', () => {
    const a = substream(7, 'flow');
    const expected = take(a, 10);
    const price = substream(7, 'price');
    take(price, 500);
    expect(take(substream(7, 'flow'), 10)).toEqual(expected);
  });

  // Golden values: if this fails, the generator's randomness changed and every
  // saved session would replay differently. Bump GENERATOR_VERSION.
  it('matches the pinned golden sequence', () => {
    expect(take(substream(42, 'price'), 3)).toEqual([3769642353, 2796275737, 2063904332]);
  });

  it('rejects bad seeds and names', () => {
    expect(() => substream(-1, 'price')).toThrow(RangeError);
    expect(() => substream(1.5, 'price')).toThrow(RangeError);
    expect(() => substream(MAX_SEED + 1, 'price')).toThrow(RangeError);
    expect(() => substream(1, '')).toThrow(RangeError);
    expect(isValidSeed(0)).toBe(true);
    expect(isValidSeed(MAX_SEED)).toBe(true);
  });
});

describe('Rng helpers', () => {
  const N = 100_000;

  it('next() is uniform on [0, 1)', () => {
    const rng = substream(1, 'test');
    let sum = 0;
    let min = 1;
    let max = 0;
    for (let i = 0; i < N; i++) {
      const x = rng.next();
      sum += x;
      min = Math.min(min, x);
      max = Math.max(max, x);
    }
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeLessThan(1);
    expect(sum / N).toBeCloseTo(0.5, 2);
  });

  it('int() covers [min, max] inclusive and evenly', () => {
    const rng = substream(2, 'test');
    const counts = new Map<number, number>();
    for (let i = 0; i < N; i++) {
      const v = rng.int(-2, 2);
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    expect([...counts.keys()].sort((a, b) => a - b)).toEqual([-2, -1, 0, 1, 2]);
    for (const c of counts.values()) expect(c / N).toBeCloseTo(0.2, 1);
    expect(() => rng.int(3, 1)).toThrow(RangeError);
  });

  it('normal() has mean ≈ 0 and sd ≈ 1', () => {
    const rng = substream(3, 'test');
    let sum = 0;
    let sq = 0;
    for (let i = 0; i < N; i++) {
      const x = rng.normal();
      sum += x;
      sq += x * x;
    }
    const mean = sum / N;
    expect(mean).toBeCloseTo(0, 1);
    expect(Math.sqrt(sq / N - mean * mean)).toBeCloseTo(1, 1);
  });

  it('chance() and pick() behave', () => {
    const rng = substream(4, 'test');
    let hits = 0;
    for (let i = 0; i < N; i++) if (rng.chance(0.3)) hits++;
    expect(hits / N).toBeCloseTo(0.3, 1);
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) seen.add(rng.pick(['a', 'b', 'c']));
    expect(seen).toEqual(new Set(['a', 'b', 'c']));
    expect(() => rng.pick([])).toThrow(RangeError);
  });
});

describe('seedFromString', () => {
  it('is stable and spreads strings', () => {
    expect(seedFromString('hello')).toBe(seedFromString('hello'));
    expect(seedFromString('hello')).not.toBe(seedFromString('hellp'));
    expect(isValidSeed(seedFromString('anything'))).toBe(true);
  });
});
