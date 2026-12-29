import { describe, expect, it } from 'vitest';
import { RTH_SECONDS, TapeBuilder, tapeHash } from '../../src/engine';

const level = (price: number, bidVol = 100, askVol = 100) => ({ price, bidVol, askVol });

describe('TapeBuilder', () => {
  it('indexes rows by second, with empty ranges for quiet seconds', () => {
    const b = new TapeBuilder(1); // forces growth
    b.startDay(-1);
    b.addSecond(0, 101, [level(100), level(101)]);
    b.addSecond(3, 102, [level(102)]);
    b.startDay(0);
    b.addSecond(1, 99, [level(99)]);
    const tape = b.build();

    expect(tape.length).toBe(4);
    expect([...tape.price]).toEqual([100, 101, 102, 99]);
    const day = tape.secIndex.get(-1) as Uint32Array;
    expect(day).toHaveLength(RTH_SECONDS + 1);
    expect([...day.slice(0, 5)]).toEqual([0, 2, 2, 2, 3]);
    expect(day[RTH_SECONDS]).toBe(3);
    const last = tape.last.get(-1) as Int32Array;
    expect([...last.slice(0, 5)]).toEqual([101, 101, 101, 102, 102]);
    expect((tape.secIndex.get(0) as Uint32Array)[RTH_SECONDS]).toBe(4);
  });

  it('rejects out-of-order data and empty rows', () => {
    const b = new TapeBuilder();
    expect(() => b.addSecond(0, 1, [level(1)])).toThrow(/startDay/);
    b.startDay(0);
    b.addSecond(5, 1, [level(1)]);
    expect(() => b.addSecond(5, 1, [level(1)])).toThrow(RangeError);
    expect(() => b.addSecond(RTH_SECONDS, 1, [level(1)])).toThrow(RangeError);
    expect(() => b.addSecond(6, 1, [level(2), level(1)])).toThrow(/ascending/);
    expect(() => b.addSecond(7, 1, [level(1, 0, 0)])).toThrow(/volume/);
    expect(() => b.startDay(-1)).toThrow(/increase/);
  });

  it('hashes differently when any value changes', () => {
    const make = (askVol: number) => {
      const b = new TapeBuilder();
      b.startDay(0);
      b.addSecond(0, 1, [level(1, 100, askVol)]);
      return b.build();
    };
    expect(tapeHash(make(5))).toBe(tapeHash(make(5)));
    expect(tapeHash(make(5))).not.toBe(tapeHash(make(6)));
  });
});
