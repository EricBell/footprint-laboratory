import { describe, expect, it } from 'vitest';
import { groupBubbles } from '../../src/analytics';
import { bubbleAt, placeBubbles, type BubbleGeometry } from '../../src/chart/bubbles';
import { chartData } from '../../src/chart/data';
import {
  generateSession,
  getSymbolConfig,
  type IcebergOrder,
  type L3Order,
} from '../../src/engine';

let id = 0;
const order = (sec: number, fields: Partial<L3Order> = {}): L3Order => ({
  id: id++,
  day: 0,
  ms: sec * 1000,
  price: 100,
  side: 'sell',
  size: 500,
  kind: 'institutional',
  groupId: 1,
  ...fields,
});
const fill = (sec: number) => order(sec, { kind: 'iceberg', groupId: 9, size: 2000 });
const iceberg = {
  id: 9,
  day: 0,
  price: 100,
  side: 'sell',
  startSec: 0,
  endSec: 600,
} as IcebergOrder;
const at = (sec: number) => ({ day: 0, sec });

describe('grouping orders into markers', () => {
  const cluster = [order(10), order(11, { size: 600 }), order(200)];

  it('makes one marker per candle and group, counting only what is revealed', () => {
    const early = groupBubbles(cluster, [], at(10), 3, 'atPrice');
    expect(early.map((b) => [b.kind, b.count, b.shares])).toEqual([['instSell', 1, 500]]);
    const later = groupBubbles(cluster, [], at(300), 3, 'atPrice');
    expect(later.map((b) => [b.barStart, b.count, b.shares])).toEqual([
      [0, 2, 1100],
      [180, 1, 500],
    ]);
    expect(groupBubbles(cluster, [], at(300), 5, 'atPrice')).toHaveLength(1);
  });

  it('shows an iceberg from its third fill', () => {
    const fills = [fill(20), fill(30), fill(200)];
    expect(groupBubbles(fills, [iceberg], at(199), 3, 'atPrice')).toEqual([]);
    const spotted = groupBubbles(fills, [iceberg], at(200), 3, 'atPrice');
    expect(spotted.map((b) => [b.kind, b.count])).toEqual([
      ['iceberg', 2],
      ['iceberg', 1],
    ]);
  });

  it('lists other orders at its price with a spotted iceberg', () => {
    const buy = order(25, { side: 'buy', groupId: 2 });
    const elsewhere = order(26, { price: 101, groupId: 3 });
    const all = [fill(20), fill(22), buy, elsewhere, fill(30)];
    const before = groupBubbles(all, [iceberg], at(26), 3, 'atPrice');
    expect(before.map((b) => b.kind)).toEqual(['instBuy', 'instSell']);
    const after = groupBubbles(all, [iceberg], at(30), 3, 'atPrice');
    expect(after.map((b) => [b.kind, b.count, b.shares])).toEqual([
      ['iceberg', 4, 6500],
      ['instSell', 1, 500],
    ]);
  });

  it('merges a candle by kind with one marker per bar', () => {
    const two = [order(10), order(20, { groupId: 2, price: 104, size: 1500 })];
    expect(groupBubbles(two, [], at(60), 3, 'atPrice')).toHaveLength(2);
    const [merged, ...rest] = groupBubbles(two, [], at(60), 3, 'onePerBar');
    expect(rest).toEqual([]);
    expect([merged?.count, merged?.shares, merged?.price]).toEqual([2, 2000, 103]);
  });
});

describe('placing markers', () => {
  const session = generateSession(1, getSymbolConfig('SPY'), '2026-12-29');
  const data = chartData(session, 3, { day: 0, sec: 20_000 }, { markers: 'atPrice' });
  const geometry: BubbleGeometry = {
    from: 0,
    to: data.bars.length,
    barWidth: 96,
    x: (i) => i * 96,
    y: (price) => -price,
    width: () => 40,
    height: 18,
    gap: 2,
  };

  it('has none unless asked for', () => {
    expect(chartData(session, 3, { day: 0, sec: 20_000 }).bubbles).toEqual([]);
    expect(data.bubbles.length).toBeGreaterThan(0);
  });

  it.each(['atPrice', 'stacked'] as const)('never overlaps them (%s)', (layout) => {
    const rects = placeBubbles(data, layout, geometry);
    expect(rects).toHaveLength(data.bubbles.length);
    for (const a of rects) {
      const under = rects.filter((b) => b !== a && b.x === a.x && Math.abs(b.y - a.y) < 18);
      expect(under).toEqual([]);
      expect(bubbleAt(rects, a.x + 1, a.y + 1)).toBe(a.bubble);
    }
    expect(bubbleAt(rects, -500, 0)).toBeNull();
  });
});
