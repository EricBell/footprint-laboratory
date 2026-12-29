/**
 * Seeded randomness for the market generator (HANDOFF §1, "Randomness").
 *
 * - `sfc32` is the generator: small, fast, 128-bit state, good statistical quality.
 * - A session number is the seed (an unsigned 32-bit integer).
 * - Each part of the generator draws from its own named sub-stream
 *   (`substream(seed, 'price/day-2')`), so adding draws to one part never shifts
 *   the numbers another part sees.
 *
 * Cross-browser repeatability: every method here uses only integer maths,
 * `+ - * /` and `Math.sqrt`, which IEEE 754 defines exactly. `Math.log`,
 * `Math.exp`, `Math.sin` and friends are NOT exactly specified and may differ
 * between JS engines, so a value from them must never decide what the market
 * does. That is why `normal()` uses the Irwin-Hall sum, not Box-Muller.
 */

export interface Rng {
  /** Unsigned 32-bit integer. */
  uint32(): number;
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [min, max], both inclusive. */
  int(min: number, max: number): number;
  /** Float in [min, max). */
  range(min: number, max: number): number;
  /** True with probability p. */
  chance(p: number): boolean;
  /** Approximately standard normal (mean 0, sd 1), clamped to ±6. */
  normal(): number;
  /** A uniformly chosen element. Throws on an empty array. */
  pick<T>(items: readonly T[]): T;
}

/** The raw sfc32 step function over a 128-bit state. Returns uint32 values. */
export function sfc32(a: number, b: number, c: number, d: number): () => number {
  return () => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return t >>> 0;
  };
}

/**
 * cyrb128: hashes a string to four 32-bit words, used to seed sfc32.
 * Public-domain hash by bryc.
 */
export function hash128(str: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** Hashes any string (e.g. a typed-in session name) to a uint32 seed. */
export function seedFromString(str: string): number {
  return hash128(str)[0];
}

/** Largest valid seed. Session numbers are 0..MAX_SEED. */
export const MAX_SEED = 0xffffffff;

export function isValidSeed(seed: number): boolean {
  return Number.isInteger(seed) && seed >= 0 && seed <= MAX_SEED;
}

const UINT32_RANGE = 0x100000000;

/** Wraps a uint32 source in the `Rng` helpers. */
export function makeRng(nextUint32: () => number): Rng {
  const next = () => nextUint32() / UINT32_RANGE;
  const rng: Rng = {
    uint32: nextUint32,
    next,
    int(min, max) {
      if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
        throw new RangeError(`int(${min}, ${max}): need integers with min <= max`);
      }
      return min + Math.floor(next() * (max - min + 1));
    },
    range(min, max) {
      return min + next() * (max - min);
    },
    chance(p) {
      return next() < p;
    },
    normal() {
      // Irwin-Hall: the sum of 12 uniforms minus 6 has mean 0 and variance 1.
      let s = 0;
      for (let i = 0; i < 12; i++) s += next();
      return s - 6;
    },
    pick(items) {
      if (items.length === 0) throw new RangeError('pick() from an empty array');
      return items[Math.floor(next() * items.length)] as (typeof items)[number];
    },
  };
  return rng;
}

/** An Rng seeded from an arbitrary string key. */
export function rngFromKey(key: string): Rng {
  const [a, b, c, d] = hash128(key);
  const raw = sfc32(a, b, c, d);
  // Discard the first outputs so similar keys diverge fully.
  for (let i = 0; i < 15; i++) raw();
  return makeRng(raw);
}

/**
 * A named, independent random stream for one part of the generator.
 * Names are paths by convention: 'price', 'flow', 'l3', 'events',
 * with the day index appended where needed: 'price/day-3', 'flow/day0'.
 */
export function substream(seed: number, name: string): Rng {
  if (!isValidSeed(seed))
    throw new RangeError(`Invalid seed ${seed}: need an integer 0..${MAX_SEED}`);
  if (name.length === 0) throw new RangeError('substream name must not be empty');
  return rngFromKey(`fpl:${seed}:${name}`);
}
