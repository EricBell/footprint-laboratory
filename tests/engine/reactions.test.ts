import { describe, expect, it } from 'vitest';
import { BarCache, findZones } from '../../src/analytics';
import { chartData } from '../../src/chart/data';
import {
  generateSession,
  getSymbolConfig,
  parseSymbolConfig,
  zoneSettings,
  type LevelReaction,
  type SessionData,
  type SymbolConfig,
} from '../../src/engine';
import raw from '../../src/engine/symbols/spy.json';

const spy = getSymbolConfig('SPY');
const DATE = '2026-12-29';
const sessions = Array.from({ length: 30 }, (_, i) => generateSession(i + 1, spy, DATE));
const all = sessions.flatMap((session) =>
  session.reactions.map((reaction) => ({ session, reaction })),
);

/** The traded prices of a reaction, and its last price. */
function traded({ tape }: SessionData, r: LevelReaction) {
  const index = tape.secIndex.get(r.day) as Uint32Array;
  const prices = tape.price.slice(index[r.startSec], index[r.endSec + 1]);
  const last = (tape.last.get(r.day) as Int32Array)[r.endSec] as number;
  return { max: Math.max(...prices), min: Math.min(...prices), last };
}

/** Ticks past the zone's far edge: the furthest trade, and where the reaction ended. */
function reach(session: SessionData, r: LevelReaction) {
  const a = r.approach === 'up' ? 1 : -1;
  const near = a === 1 ? r.low : r.high;
  const far = a === 1 ? r.high : r.low;
  const { max, min, last } = traded(session, r);
  return {
    past: ((a === 1 ? max : min) - far) * a,
    end: (last - far) * a,
    back: (near - last) * a,
  };
}

const withOdds = (minor: object, major: object): SymbolConfig =>
  parseSymbolConfig({ ...raw, levelReactions: { minor, major } }, 'test.json');

describe('level reactions', () => {
  it('happen several times a day, at both strengths', () => {
    const perDay = all.length / (sessions.length * 6);
    expect(perDay).toBeGreaterThan(5);
    expect(perDay).toBeLessThan(20);
    expect(all.some(({ reaction }) => reaction.strength === 'major')).toBe(true);
  });

  it('follow the configured shares', () => {
    for (const strength of ['minor', 'major'] as const) {
      const of = all.filter(({ reaction }) => reaction.strength === strength);
      const share = (outcome: LevelReaction['outcome']) =>
        (100 * of.filter(({ reaction }) => reaction.outcome === outcome).length) / of.length;
      const odds = spy.levelReactions[strength];
      expect(Math.abs(share('hold') - odds.holdPct)).toBeLessThan(8);
      expect(Math.abs(share('false_break') - odds.falseBreakPct)).toBeLessThan(6);
      expect(Math.abs(share('breakout') - odds.breakoutPct)).toBeLessThan(8);
    }
  });

  it('show in the tape as what they are called', () => {
    for (const { session, reaction } of all) {
      const { past, end, back } = reach(session, reaction);
      if (reaction.outcome === 'hold') {
        expect(past).toBeLessThanOrEqual(0);
        expect(back).toBeGreaterThanOrEqual(20);
      } else if (reaction.outcome === 'false_break') {
        expect(past).toBeGreaterThanOrEqual(3);
        expect(past).toBeLessThanOrEqual(10);
        expect(back).toBeGreaterThanOrEqual(20);
      } else {
        expect(past).toBeGreaterThanOrEqual(22);
        expect(end).toBeGreaterThanOrEqual(12);
      }
    }
  });

  it('react to zones exactly as the chart works them out', { timeout: 60_000 }, () => {
    const caches = new Map(sessions.map((s) => [s, new BarCache(s.tape)]));
    for (const { session, reaction } of all) {
      const candles = (caches.get(session) as BarCache).get(3, 1).buildClosed(reaction.knownAt);
      expect(findZones(candles, zoneSettings(spy))).toContainEqual({
        low: reaction.low,
        high: reaction.high,
        line: reaction.price,
        hits: reaction.hits,
      });
      expect(reaction.knownAt.day * 86400 + reaction.knownAt.sec).toBeLessThan(
        reaction.day * 86400 + reaction.startSec,
      );
    }
  });

  it('never overlap a scripted event', () => {
    for (const { session, reaction } of all) {
      const clash = session.events.some(
        (e) =>
          e.day === reaction.day && e.startSec <= reaction.endSec && e.endSec >= reaction.startSec,
      );
      expect(clash).toBe(false);
    }
  });

  it('change with the settings alone', () => {
    const odds = { holdPct: 0, falseBreakPct: 0, breakoutPct: 100 };
    const config = withOdds(
      { hits: 8, ...odds },
      { hits: 15, holdPct: 100, falseBreakPct: 0, breakoutPct: 0 },
    );
    const { reactions } = generateSession(1, config, DATE);
    expect(reactions.length).toBeGreaterThan(0);
    for (const r of reactions) {
      expect(r.hits).toBeGreaterThanOrEqual(8);
      expect(r.strength).toBe(r.hits >= 15 ? 'major' : 'minor');
      expect(r.outcome).toBe(r.strength === 'major' ? 'hold' : 'breakout');
    }
  });

  it('are shown in the chart data for debugging only', () => {
    const session = sessions[0] as SessionData;
    const at = { day: 0, sec: 23399 };
    expect(chartData(session, 3, at).reactions).toEqual([]);
    expect(chartData(session, 3, at, { debug: true }).reactions).toHaveLength(
      session.reactions.length,
    );
  });

  it('marks the strength of the zones for debugging only', () => {
    const session = sessions[0] as SessionData;
    const at = { day: 0, sec: 23399 };
    expect(chartData(session, 3, at).zones.every((l) => l.strength === undefined)).toBe(true);
    for (const zone of chartData(session, 3, at, { debug: true }).zones) {
      expect(zone.strength).toBe(zone.hits >= spy.levelReactions.major.hits ? 'major' : 'minor');
    }
  });
});

describe('level reaction settings', () => {
  const minor = { hits: 5, holdPct: 45, falseBreakPct: 15, breakoutPct: 40 };
  const major = { hits: 12, holdPct: 60, falseBreakPct: 20, breakoutPct: 20 };

  it.each([
    ['too few hits', { hits: 1 }, {}, /minor\.hits: must be a whole number from 2 to 100/],
    ['too many hits', {}, { hits: 101 }, /major\.hits: must be a whole number from 2 to 100/],
    ['a part of a hit', { hits: 3.5 }, {}, /minor\.hits: must be a whole number/],
    ['a negative share', { holdPct: -5 }, {}, /minor\.holdPct: must be a whole number from 0/],
    ['a share over 100', {}, { holdPct: 101 }, /major\.holdPct: must be a whole number from 0/],
    ['text', { holdPct: '45' }, {}, /minor\.holdPct: must be a whole number/],
    ['shares not adding to 100', { holdPct: 50 }, {}, /minor: .*exactly 100 \(is 105\)/],
    ['major no more hits than minor', {}, { hits: 5 }, /major\.hits: must be more than minor/],
    [
      'major as easy to break',
      {},
      { holdPct: 40, breakoutPct: 40 },
      /major\.breakoutPct: must be lower than minor\.breakoutPct/,
    ],
    ['a missing setting', { hits: undefined }, {}, /minor\.hits/],
    ['a misspelled setting', { holdPc: 45 }, {}, /minor: .*holdPc/],
  ])('rejects %s', (_, badMinor, badMajor, message) => {
    expect(() => withOdds({ ...minor, ...badMinor }, { ...major, ...badMajor })).toThrow(message);
  });

  it.each([
    ['a zone narrower than a tick', { zoneMinTicks: 0 }, /zoneMinTicks: must be a whole number/],
    ['limits the wrong way round', { zoneMinTicks: 60 }, /zoneMinTicks: must not be above/],
    ['no wick', { wickMinTicks: 0 }, /wickMinTicks: must be a whole number/],
  ])('rejects %s', (_, bad, message) => {
    expect(() => parseSymbolConfig({ ...raw, ...bad }, 'test.json')).toThrow(message);
  });

  it('rejects a file without them', () => {
    const rest: Record<string, unknown> = { ...raw };
    delete rest.levelReactions;
    expect(() => parseSymbolConfig(rest, 'test.json')).toThrow(/levelReactions/);
  });
});
