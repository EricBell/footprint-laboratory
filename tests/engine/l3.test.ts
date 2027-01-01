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

const seconds = (orders: readonly L3Order[]) => orders.map((o) => Math.floor(o.ms / 1000));

describe('large orders', () => {
  it('never hold more shares than traded at their price, second and side', () => {
    for (const session of sessions) {
      const tape = rows(session);
      const used = new Map<string, number>();
      for (const o of session.l3) {
        const key = `${o.day}:${Math.floor(o.ms / 1000)}:${o.price}`;
        const total = (used.get(`${key}:${o.side}`) ?? 0) + o.size;
        used.set(`${key}:${o.side}`, total);
        const row = tape.get(key);
        expect(row).toBeDefined();
        expect(total).toBeLessThanOrEqual((o.side === 'buy' ? row?.ask : row?.bid) as number);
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

  it('refill icebergs with 2,000-share clips at the defended price', () => {
    for (const session of sessions) {
      const defenses = session.events.filter((e) => e.type === 'iceberg_defense');
      const icebergs = groups(session).filter((g) => g[0]?.kind === 'iceberg');
      expect(icebergs).toHaveLength(defenses.length);
      for (const group of icebergs) {
        const event = session.events[group[0]?.eventId as number];
        expect(event?.type).toBe('iceberg_defense');
        const side = event?.direction === 'up' ? 'sell' : 'buy';
        const clips = group.filter((o) => o.side === side);
        expect(clips.length).toBeGreaterThanOrEqual(15);
        expect(clips.length).toBeLessThanOrEqual(60);
        expect(clips.every((o) => o.size === 2000 && o.price === event?.price)).toBe(true);
        // Refills follow each other within seconds, apart from price leaving and coming back.
        const gaps = seconds(clips)
          .slice(1)
          .map((s, i) => s - (seconds(clips)[i] as number));
        gaps.sort((a, b) => a - b);
        expect(gaps[gaps.length >> 1]).toBeLessThanOrEqual(12);
      }
    }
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
