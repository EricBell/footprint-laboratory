import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FOOTPRINT_SETTINGS as DEFAULTS,
  footprintMarks,
  stackedZones,
  stripCell,
  type Bar,
  type BarRow,
  type FootprintSettings,
} from '../../src/analytics';

/** [bid, ask] pairs written top row first, as they read on the chart. ×2 rows. */
type Column = [number, number][];

const BASE = 73_800;

function bar(
  column: Column,
  options: { base?: number; startSec?: number; close?: number } = {},
): Bar {
  const base = options.base ?? BASE;
  const rows: BarRow[] = [...column]
    .reverse()
    .map(([bidVol, askVol], i) => ({ price: base + 2 * i, bidVol, askVol }));
  const bidVol = rows.reduce((a, r) => a + r.bidVol, 0);
  const askVol = rows.reduce((a, r) => a + r.askVol, 0);
  return {
    day: 0,
    startSec: options.startSec ?? 0,
    open: base,
    high: base + 2 * rows.length - 1,
    low: base,
    close: options.close ?? base,
    volume: bidVol + askVol,
    bidVol,
    askVol,
    rows,
  };
}

const marksOf = (column: Column, settings: Partial<FootprintSettings> = {}) =>
  footprintMarks(bar(column), { ...DEFAULTS, ...settings });

/** The marks, numbered from the top row like the column. */
function read(column: Column, settings: Partial<FootprintSettings> = {}) {
  const marks = marksOf(column, settings);
  const top = [...marks.rows].reverse();
  const where = (flag: 'buyImbalance' | 'sellImbalance' | 'bigCluster') =>
    top.flatMap((row, i) => (row[flag] ? [i] : []));
  return {
    ...marks,
    poc: column.length - 1 - marks.poc,
    buy: where('buyImbalance'),
    sell: where('sellImbalance'),
    big: where('bigCluster'),
  };
}

// Whole columns copied from Figure 1 (docs/reference/fig1-chart.png).
const AT_1403: Column = [
  [3300, 5600],
  [12300, 9300],
  [9300, 13700],
  [11500, 8700],
  [6800, 2500],
  [1700, 598],
];
const AT_1415: Column = [
  [336, 939],
  [4500, 16500],
  [5300, 2200],
  [676, 1300],
  [2300, 3300],
  [1200, 3600],
  [3300, 5900],
  [115, 426],
  [36, 250],
  [2700, 3600],
  [3600, 19400],
  [771, 1200],
  [2000, 4000],
  [2600, 9400],
  [4200, 1300],
  [1900, 705],
  [4700, 2600],
  [3900, 3400],
  [14300, 8300],
  [3600, 2400],
  [4100, 1500],
];
const AT_1421: Column = [
  [1800, 130000],
  [1600, 3900],
  [329, 4300],
  [5600, 3400],
  [3800, 2900],
  [5500, 3300],
  [3800, 1000],
  [2500, 664],
  [1800, 7300],
  [10100, 16400],
  [4100, 6300],
  [562, 2700],
  [3100, 2900],
  [6000, 5700],
  [1700, 3600],
  [3500, 5200],
  [2300, 6500],
  [6600, 8500],
  [7600, 7100],
  [2400, 503],
];

describe('Figure 1 columns', () => {
  it('14:03: no imbalances, exhaustion at the low only', () => {
    expect(read(AT_1403)).toMatchObject({
      poc: 2,
      buy: [],
      sell: [],
      unfinishedHigh: true,
      unfinishedLow: true,
      exhaustionHigh: false,
      exhaustionLow: true,
    });
  });

  it('14:15: exhaustion at the high, and the coloured numbers', () => {
    expect(read(AT_1415)).toMatchObject({
      poc: 10,
      buy: [1, 2, 6, 7, 10],
      sell: [1, 9, 16, 18],
      unfinishedHigh: true,
      unfinishedLow: true,
      exhaustionHigh: true,
      exhaustionLow: false,
    });
  });

  it('14:21: the 16.4K vs 4.1K buy imbalance, and Max − Min', () => {
    const marks = read(AT_1421);
    expect(marks).toMatchObject({ poc: 0, buy: [0, 1, 9, 10, 13], sell: [] });
    expect(AT_1421[9]?.[1]).toBe(16400);
    expect(AT_1421[10]?.[0]).toBe(4100);

    const { max, min } = stripCell(bar(AT_1421));
    expect(max).toBe(128_200);
    expect(min).toBe(-2800);
    expect(max - min).toBe(131_000);
  });
});

describe('imbalances', () => {
  it('compares diagonally, inclusive of the ratio', () => {
    const column: Column = [
      [0, 300],
      [100, 0],
    ];
    expect(read(column).buy).toEqual([0]);
    expect(read(column, { imbalanceRatio: 3.1 }).buy).toEqual([]);
  });

  it('counts a zero on the other side only if this side passes the minimum', () => {
    const column: Column = [
      [0, 40],
      [0, 0],
    ];
    expect(read(column).buy).toEqual([0]);
    expect(read(column, { minImbalanceVol: 41 }).buy).toEqual([]);
    expect(
      read([
        [0, 0],
        [40, 0],
      ]).sell,
    ).toEqual([1]);
  });

  it('never marks a zero, or a row without a diagonal neighbor', () => {
    const column: Column = [
      [500, 0],
      [0, 500],
    ];
    expect(read(column)).toMatchObject({ buy: [], sell: [] });
  });
});

describe('POC', () => {
  const tied: Column = [
    [50, 50],
    [10, 10],
    [50, 50],
  ];

  it('breaks a tie toward the close', () => {
    const at = (close: number) => footprintMarks(bar(tied, { close }), DEFAULTS).poc;
    expect(at(BASE + 5)).toBe(2);
    expect(at(BASE + 3)).toBe(2);
    expect(at(BASE + 1)).toBe(0);
    expect(at(BASE + 2)).toBe(0); // equally far: the lower row
  });
});

describe('big cluster', () => {
  const column: Column = [
    [100, 100],
    [400, 100],
  ];

  it('marks rows at or over the threshold, and is off at 0', () => {
    expect(read(column, { bigClusterVol: 500 }).big).toEqual([1]);
    expect(read(column).big).toEqual([]);
  });
});

describe('UA and EXH', () => {
  // Figure 7: the high has both sides at 1:40, then a new high trades on one side only.
  const at140: Column = [
    [1000, 324],
    [720, 955],
  ];

  it('drops UA when the new high trades on one side only', () => {
    expect(read(at140).unfinishedHigh).toBe(true);
    expect(read([[0, 69], ...at140]).unfinishedHigh).toBe(false);
  });

  it('has no UA on a one-row bar', () => {
    expect(read([[503, 2600]])).toMatchObject({ unfinishedHigh: false, unfinishedLow: false });
  });

  it('needs less than 25% of the next row for EXH', () => {
    const column = (volume: number): Column => [
      [volume, 0],
      [500, 500],
    ];
    expect(read(column(249)).exhaustionHigh).toBe(true);
    expect(read(column(250)).exhaustionHigh).toBe(false);
  });

  it('has no EXH on a one-row bar', () => {
    expect(read([[5, 5]])).toMatchObject({ exhaustionHigh: false, exhaustionLow: false });
  });

  it('can be switched off', () => {
    expect(read(AT_1403, { unfinishedAuctions: false, exhaustionPrints: false })).toMatchObject({
      unfinishedHigh: false,
      unfinishedLow: false,
      exhaustionLow: false,
    });
  });
});

describe('stacked zones', () => {
  // Three stacked buy imbalances on the top three rows: ticks BASE+2..BASE+7.
  const buying: Column = [
    [10, 900],
    [10, 900],
    [10, 900],
    [100, 100],
  ];
  const selling: Column = [...buying].reverse().map(([bid, ask]) => [ask, bid]);
  const quiet: Column = [
    [100, 100],
    [100, 100],
  ];

  const zonesOf = (bars: Bar[], settings: Partial<FootprintSettings> = {}) => {
    const all = { ...DEFAULTS, ...settings };
    return stackedZones(
      bars,
      bars.map((b) => footprintMarks(b, all)),
      all,
    );
  };

  it('spans the imbalanced rows', () => {
    expect(zonesOf([bar(buying)])).toEqual([
      { side: 'buy', day: 0, startSec: 0, low: BASE + 2, high: BASE + 7, end: null },
    ]);
    expect(zonesOf([bar(selling)])).toMatchObject([{ side: 'sell', low: BASE, high: BASE + 5 }]);
  });

  it('needs the minimum number of adjacent rows, and can be switched off', () => {
    expect(zonesOf([bar(buying)], { minStackedLevels: 4 })).toEqual([]);
    expect(zonesOf([bar(buying)], { stackedZones: false })).toEqual([]);
  });

  it('survives a partial retrace and ends on a full trade-through', () => {
    const partial = bar(quiet, { base: BASE + 2, startSec: 180 }); // low on the zone's low
    const through = bar(quiet, { base: BASE, startSec: 360 });
    expect(zonesOf([bar(buying), partial])[0]?.end).toBeNull();
    expect(zonesOf([bar(buying), partial, through])[0]?.end).toEqual({ day: 0, startSec: 360 });
  });

  it('ends a sell zone when price trades above it', () => {
    const inside = bar(quiet, { base: BASE + 2, startSec: 180 }); // high = zone high
    const above = bar(quiet, { base: BASE + 4, startSec: 360 });
    expect(zonesOf([bar(selling), inside])[0]?.end).toBeNull();
    expect(zonesOf([bar(selling), inside, above])[0]?.end).toEqual({ day: 0, startSec: 360 });
  });
});
