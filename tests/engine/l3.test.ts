import { describe, expect, it } from 'vitest';
import {
  generateSession,
  getSymbolConfig,
  parseSymbolConfig,
  type L3Order,
  type SessionData,
} from '../../src/engine';
import raw from '../../src/engine/symbols/spy.json';

const spy = getSymbolConfig('SPY');
const DATE = '2026-12-29';
const sessions = Array.from({ length: 10 }, (_, i) => generateSession(i + 1, spy, DATE));
const quiet = parseSymbolConfig(
  { ...raw, largeOrders: { ...raw.largeOrders, crossesPerHour: 0 } },
  'test.json',
);

/** The tape row of a day, second and price. */
function rows({ tape }: SessionData) {
  const map = new Map<string, { bid: number; ask: number }>();
  for (let i = 0; i < tape.length; i++) {
    map.set(`${tape.day[i]}:${tape.sec[i]}:${tape.price[i]}`, {
      bid: tape.bidVol[i] as number,
      ask: tape.askVol[i] as number,
    });
  }
  return map;
}

function groups(session: SessionData) {
  const map = new Map<number, L3Order[]>();
  for (const order of session.l3) {
    map.set(order.groupId, [...(map.get(order.groupId) ?? []), order]);
  }
  return [...map.values()];
}

/** The tape column holding an order's shares: a resting order is filled by the other side. */
const columnOf = (o: L3Order) =>
  (o.side === 'buy') === (o.kind !== 'iceberg') ? ('ask' as const) : ('bid' as const);

const seconds = (orders: readonly L3Order[]) => orders.map((o) => Math.floor(o.ms / 1000));

describe('large orders', () => {
  it('never hold more shares than traded against their price, second and side', () => {
    for (const session of sessions) {
      const tape = rows(session);
      const used = new Map<string, number>();
      for (const o of session.l3) {
        const key = `${o.day}:${Math.floor(o.ms / 1000)}:${o.price}`;
        const column = columnOf(o);
        const total = (used.get(`${key}:${column}`) ?? 0) + o.size;
        used.set(`${key}:${column}`, total);
        const row = tape.get(key);
        expect(row).toBeDefined();
        expect(total).toBeLessThanOrEqual(row?.[column] as number);
      }
    }
  });

  it('are numbered oldest first within each day', () => {
    for (const { l3 } of sessions) {
      l3.forEach((order, i) => {
        expect(order.id).toBe(i);
        const before = l3[i - 1];
        if (before?.day === order.day) expect(order.ms).toBeGreaterThanOrEqual(before.ms);
      });
    }
  });

  it('come in clusters of 500s and 600s at one price within seconds', () => {
    const clusters = sessions.flatMap(groups).filter((g) => g[0]?.kind === 'institutional');
    for (const group of clusters) {
      expect(group.length).toBeGreaterThanOrEqual(4);
      expect(group.length).toBeLessThanOrEqual(20);
      expect(new Set(group.map((o) => `${o.price}:${o.side}`)).size).toBe(1);
      expect(group.every((o) => o.size === 500 || o.size === 600)).toBe(true);
      expect(Math.max(...seconds(group)) - Math.min(...seconds(group))).toBeLessThan(4);
    }
    const perHour = clusters.length / (sessions.length * 6 * 6.5);
    expect(perHour).toBeGreaterThan(5);
    expect(perHour).toBeLessThan(15);
  });

  it('adds the same to both sides with a cross, so delta is unchanged', () => {
    const delta = ({ tape }: SessionData) => {
      let n = 0;
      for (let i = 0; i < tape.length; i++) {
        n += (tape.askVol[i] as number) - (tape.bidVol[i] as number);
      }
      return n;
    };
    const busy = parseSymbolConfig(
      { ...raw, largeOrders: { ...raw.largeOrders, crossesPerHour: 60 } },
      'test.json',
    );
    const many = generateSession(1, busy, DATE);
    const without = generateSession(1, quiet, DATE);
    expect(without.l3.some((o) => o.kind === 'cross')).toBe(false);
    const crosses = many.l3.filter((o) => o.kind === 'cross');
    expect(crosses.length).toBeGreaterThan(1000);
    // Crosses are drawn last, so the rest of the day is the same in both.
    expect(delta(many)).toBe(delta(without));
    for (const group of groups(many).filter((g) => g[0]?.kind === 'cross')) {
      expect(group).toHaveLength(2);
      expect(group[0]?.size).toBe(group[1]?.size);
      expect(new Set(group.map((o) => o.side)).size).toBe(2);
      expect((group[0]?.size ?? 0) * 2).toBeGreaterThanOrEqual(2000);
      expect((group[0]?.size ?? 0) * 2).toBeLessThanOrEqual(10001);
    }
  });

  it('leave prices, zones and reactions alone', () => {
    const none = parseSymbolConfig(
      { ...raw, largeOrders: { ...raw.largeOrders, clustersPerHour: 0, crossesPerHour: 0 } },
      'test.json',
    );
    const a = generateSession(1, none, DATE);
    const b = sessions[0] as SessionData;
    expect(b.tape.price).toEqual(a.tape.price);
    expect(b.tape.last).toEqual(a.tape.last);
    expect(b.reactions).toEqual(a.reactions);
  });

  it.each([
    ['a negative rate', { clustersPerHour: -1 }, /clustersPerHour: must be a whole number/],
    ['a cross range the wrong way round', { crossSize: [500, 200] }, /crossSize: first value/],
    ['a tiny cross', { crossSize: [1, 200] }, /crossSize\.0: must be a whole number/],
  ])('rejects %s', (_, bad, message) => {
    const largeOrders = { ...raw.largeOrders, ...bad };
    expect(() => parseSymbolConfig({ ...raw, largeOrders }, 'test.json')).toThrow(message);
  });
});

describe('iceberg orders', () => {
  const many = Array.from({ length: 30 }, (_, i) => generateSession(i + 1, spy, DATE));
  const all = many.flatMap((session) => session.icebergs.map((order) => ({ session, order })));
  const fills = (session: SessionData, id: number) =>
    session.l3.filter((o) => o.kind === 'iceberg' && o.groupId === id);

  it('keep executed, visible, hidden and cancelled adding up to the total', () => {
    for (const { session, order } of all) {
      const { total, executed, visible, hidden, cancelled, ending } = order;
      expect(executed + visible + hidden + cancelled).toBe(total);
      expect(fills(session, order.id).reduce((a, o) => a + o.size, 0)).toBe(executed);
      if (ending === 'filled') expect(executed).toBe(total);
      if (ending === 'cancelled') expect([visible, hidden]).toEqual([0, 0]);
      if (ending === 'cancelled') expect(cancelled).toBeGreaterThan(0);
      if (ending === 'resting') {
        expect(cancelled).toBe(0);
        expect(visible).toBeGreaterThan(0);
      }
    }
  });

  it('are sized from the average daily volume, filled a slice at a time', () => {
    for (const { session, order } of all) {
      expect(order.total).toBeGreaterThanOrEqual(45_000);
      expect(order.total).toBeLessThanOrEqual(225_000);
      expect(order.visibleSize / order.total).toBeGreaterThan(0.0099);
      expect(order.visibleSize / order.total).toBeLessThan(0.0301);
      for (const fill of fills(session, order.id)) {
        expect(fill.side).toBe(order.side);
        expect(fill.price).toBe(order.price);
        expect(fill.size).toBeLessThanOrEqual(Math.round(order.visibleSize * 1.2));
      }
    }
  });

  it('are never traded through while they are there', () => {
    for (const { session, order } of all) {
      const { tape } = session;
      const index = tape.secIndex.get(order.day) as Uint32Array;
      for (
        let i = index[order.startSec + 1] as number;
        i < (index[order.endSec + 1] as number);
        i++
      ) {
        const past = ((tape.price[i] as number) - order.price) * (order.side === 'buy' ? -1 : 1);
        expect(past).toBeLessThanOrEqual(0);
      }
    }
  });

  it('end held, filled or cancelled by the configured shares in iceberg defenses', () => {
    const defenses = all.filter(({ order }) => order.eventId !== undefined);
    const share = (ending: string) =>
      (100 * defenses.filter(({ order }) => order.ending === ending).length) / defenses.length;
    expect(defenses.length).toBeGreaterThan(200);
    expect(Math.abs(share('resting') - 60)).toBeLessThan(8);
    expect(Math.abs(share('filled') - 25)).toBeLessThan(7);
    expect(Math.abs(share('cancelled') - 15)).toBeLessThan(6);
    for (const { session, order } of defenses) {
      const event = session.events[order.eventId as number];
      const held = order.side === 'buy' ? 'up' : 'down';
      expect(event?.type).toBe('iceberg_defense');
      expect(event?.direction === held).toBe(order.ending === 'resting');
    }
  });

  it('sit at some zone reactions, whatever the outcome', () => {
    const reactions = many.flatMap((s) => s.reactions);
    const rate = (outcome: string) => {
      const of = reactions.filter((r) => r.outcome === outcome);
      return (100 * of.filter((r) => r.iceberg).length) / of.length;
    };
    for (const outcome of ['hold', 'false_break', 'breakout']) {
      expect(Math.abs(rate(outcome) - 25)).toBeLessThan(8);
    }
    for (const r of reactions) {
      if (!r.iceberg) continue;
      expect(r.iceberg.side).toBe(r.approach === 'up' ? 'sell' : 'buy');
      expect(r.iceberg.ending === 'resting').toBe(r.outcome === 'hold');
      expect(r.iceberg.price).toBeGreaterThanOrEqual(r.low);
      expect(r.iceberg.price).toBeLessThanOrEqual(r.high);
    }
  });

  it.each([
    ['shares that do not add to 100', { heldPct: 70 }, /iceberg: .*exactly 100 \(is 110\)/],
    ['a total of nothing', { totalPctAdv: [0, 0.5] }, /totalPctAdv\.0: must be a number above 0/],
    ['sizes the wrong way round', { visiblePctTotal: [3, 1] }, /visiblePctTotal: first value/],
    ['too many zone reactions', { zoneReactionPct: 120 }, /zoneReactionPct: must be a whole/],
  ])('reject %s', (_, bad, message) => {
    const iceberg = { ...raw.iceberg, ...bad };
    expect(() => parseSymbolConfig({ ...raw, iceberg }, 'test.json')).toThrow(message);
  });
});
