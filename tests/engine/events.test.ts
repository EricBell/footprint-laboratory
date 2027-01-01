import { describe, expect, it } from 'vitest';
import {
  EVENT_TYPES,
  RTH_SECONDS,
  VOLUME_BUCKET_SECONDS,
  generateSession,
  getSymbolConfig,
  volumeBucket,
  type EventType,
  type MarketEvent,
  type SessionData,
} from '../../src/engine';
import { chartData } from '../../src/chart/data';

const spy = getSymbolConfig('SPY');
const sessions = Array.from({ length: 20 }, (_, i) => generateSession(i + 1, spy, '2026-12-29'));

/** Volume at each price over the seconds `[from, to]` of a day. */
function profile({ tape }: SessionData, day: number, from: number, to: number) {
  const index = tape.secIndex.get(day) as Uint32Array;
  const rows = new Map<number, number>();
  let bid = 0;
  let ask = 0;
  for (let i = index[from] as number; i < (index[to + 1] as number); i++) {
    const shares = (tape.bidVol[i] as number) + (tape.askVol[i] as number);
    rows.set(tape.price[i] as number, (rows.get(tape.price[i] as number) ?? 0) + shares);
    bid += tape.bidVol[i] as number;
    ask += tape.askVol[i] as number;
  }
  const prices = [...rows.keys()];
  return { rows, bid, ask, low: Math.min(...prices), high: Math.max(...prices) };
}

/** Usual volume for the time of day over the same seconds. */
function usual(from: number, to: number) {
  const total = spy.intradayVolumeCurve.reduce((a, b) => a + b, 0);
  let sum = 0;
  for (let s = from; s <= to; s++) {
    const weight = spy.intradayVolumeCurve[volumeBucket(s)] as number;
    sum += (spy.avgDailyVolume * weight) / total / VOLUME_BUCKET_SECONDS;
  }
  return sum;
}

const last = ({ tape }: SessionData, day: number, sec: number) =>
  (tape.last.get(day) as Int32Array)[sec] as number;

/** Every event of a type, with its signature's volume profile. */
function all(type: EventType) {
  return sessions.flatMap((session) =>
    session.events
      .filter((e) => e.type === type)
      .map((event) => {
        const sig = profile(session, event.day, event.startSec, event.revealSec);
        const d = event.direction === 'up' ? 1 : -1;
        const heat = (sig.bid + sig.ask) / usual(event.startSec, event.revealSec);
        const after = (last(session, event.day, event.endSec) - event.price) * d;
        const seconds = event.revealSec - event.startSec + 1;
        return { session, event, sig, d, heat, after, seconds };
      }),
  );
}

describe('event schedule', () => {
  const days = sessions.flatMap((s) =>
    s.days.map((d) => s.events.filter((e) => e.day === d.dayIndex)),
  );

  it('puts 6-12 events in every day, mixing all four types', () => {
    for (const events of days) {
      expect(events.length).toBeGreaterThanOrEqual(6);
      expect(events.length).toBeLessThanOrEqual(12);
      expect(new Set(events.map((e) => e.type)).size).toBe(EVENT_TYPES.length);
    }
  });

  it('keeps them apart and inside 09:40-15:50', () => {
    for (const events of days) {
      let free = 10 * 60;
      for (const e of events) {
        expect(e.startSec).toBeGreaterThanOrEqual(free);
        expect(e.revealSec).toBeGreaterThan(e.startSec);
        expect(e.endSec).toBeGreaterThan(e.revealSec);
        free = e.endSec + 10 * 60;
      }
      expect(events.at(-1)?.endSec).toBeLessThan(RTH_SECONDS - 10 * 60);
    }
  });

  it('logs facts from the tape, drillable on the session day only', () => {
    for (const session of sessions) {
      for (const e of session.events as MarketEvent[]) {
        const { bid, ask } = profile(session, e.day, e.startSec, e.revealSec);
        expect(e.facts).toMatchObject({ volume: bid + ask, delta: ask - bid });
        expect(e.drillable).toBe(e.day === 0);
      }
    }
  });

  it('gives the same events for the same session number', () => {
    expect(generateSession(1, spy, '2026-12-29').events).toEqual(sessions[0]?.events);
  });
});

describe('event signatures', () => {
  it('absorption: heavy aggression pinned within 2 ticks, then a turn', () => {
    for (const { sig, d, heat, after, seconds } of all('absorption')) {
      expect(seconds).toBeGreaterThanOrEqual(60);
      expect(seconds).toBeLessThanOrEqual(120);
      expect(sig.high - sig.low).toBeLessThanOrEqual(2);
      expect((d === 1 ? sig.bid : sig.ask) / (sig.bid + sig.ask)).toBeGreaterThan(0.7);
      expect(heat).toBeGreaterThan(2.5);
      expect(after).toBeGreaterThanOrEqual(15);
    }
  });

  it('exhaustion: a thin, fading push to a new extreme, then a turn', () => {
    for (const { session, event, sig, d, after, seconds } of all('exhaustion')) {
      expect(seconds).toBeGreaterThanOrEqual(60);
      expect(seconds).toBeLessThanOrEqual(182);
      const extreme = d === 1 ? sig.low : sig.high;
      expect(extreme).toBe(event.price);
      const before = profile(session, event.day, event.startSec - 600, event.startSec - 1);
      expect(d === 1 ? before.low - extreme : extreme - before.high).toBeGreaterThan(0);
      expect(sig.rows.get(extreme) as number).toBeLessThan(0.25 * (sig.rows.get(extreme + d) ?? 0));
      const third = Math.floor(seconds / 3);
      const volume = (from: number) => {
        const p = profile(session, event.day, from, from + third - 1);
        return p.bid + p.ask;
      };
      expect(volume(event.revealSec - third + 1)).toBeLessThan(volume(event.startSec));
      expect(after).toBeGreaterThanOrEqual(15);
    }
  });

  it('iceberg defense: 3-5 tests of a price, then away from it or through it', () => {
    for (const { event, sig, heat, after, seconds } of all('iceberg_defense')) {
      expect(event.facts.tests).toBeGreaterThanOrEqual(3);
      expect(event.facts.tests).toBeLessThanOrEqual(5);
      expect(seconds).toBeGreaterThanOrEqual(180);
      expect(seconds).toBeLessThanOrEqual(480);
      // Nothing trades through the price during the tests, whichever way it ends.
      expect(Math.min(event.price - sig.low, sig.high - event.price)).toBeGreaterThanOrEqual(-0);
      expect(event.price === sig.low || event.price === sig.high).toBe(true);
      expect(sig.rows.get(event.price)).toBe(Math.max(...sig.rows.values()));
      expect(heat).toBeGreaterThan(1.5);
      expect(after).toBeGreaterThanOrEqual(15);
    }
  });

  it('breakout: a tight range, then a fast, one-sided move that holds', () => {
    for (const { session, event, d, after } of all('breakout')) {
      const { rangeLow = 0, rangeHigh = 0 } = event.facts;
      expect(rangeHigh - rangeLow).toBeLessThanOrEqual(20);
      // The fast move is the last part of the signature, at most 2 minutes.
      const range = profile(session, event.day, event.startSec, event.revealSec - 120);
      expect(range.low).toBeGreaterThanOrEqual(rangeLow);
      expect(range.high).toBeLessThanOrEqual(rangeHigh);
      expect(range.high - range.low).toBeLessThanOrEqual(20);
      const move = profile(session, event.day, event.revealSec - 69, event.revealSec);
      const delta = (move.ask - move.bid) * d;
      expect(delta / (move.ask + move.bid)).toBeGreaterThan(0.3);
      expect((move.ask + move.bid) / usual(event.revealSec - 69, event.revealSec)).toBeGreaterThan(
        2,
      );
      expect((last(session, event.day, event.revealSec) - event.price) * d).toBeGreaterThanOrEqual(
        30,
      );
      expect(after).toBeGreaterThanOrEqual(20);
    }
  });
});

describe('events in the chart data', () => {
  const session = sessions[0] as SessionData;
  const at = (sec: number, debug: boolean) =>
    chartData(session, 3, { day: 0, sec }, { debug }).events;

  it('are left out unless debugging, and never run ahead of playback', () => {
    expect(at(RTH_SECONDS - 1, false)).toEqual([]);
    const today = session.events.filter((e) => e.day === 0);
    const history = session.events.length - today.length;
    expect(at(-1, true)).toHaveLength(history);
    const first = today[0] as MarketEvent;
    const early = at(first.startSec, true);
    expect(early).toHaveLength(history + 1);
    const span = early.at(-1);
    expect(span?.to).toBe(span?.from);
  });
});
