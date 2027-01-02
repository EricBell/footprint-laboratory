import { describe, expect, it } from 'vitest';
import { handleRequest, type SessionData } from '../../src/engine';
import {
  MAX_DRILLS,
  MIN_GAP_SEC,
  explain,
  isQuiet,
  planDrills,
  type Drill,
  practiceDrill,
} from '../../src/training';

function session(seed: number): SessionData {
  const { response } = handleRequest(
    { id: 1, type: 'generate', seed, symbol: 'SPY', playDate: '2027-01-04' },
    () => 0,
  );
  if (response.type !== 'done') throw new Error('no session');
  return response.session;
}

const sessions = Array.from({ length: 6 }, (_, i) => session(i + 1));

describe('planDrills', () => {
  it('keeps them apart, few enough, and matching the event log', () => {
    let decoys = 0;
    let total = 0;
    for (const s of sessions) {
      const plan = planDrills(s);
      expect(plan.length).toBeGreaterThan(0);
      expect(plan.length).toBeLessThanOrEqual(MAX_DRILLS);
      for (const [i, drill] of plan.entries()) {
        if (i > 0)
          expect(drill.sec - (plan[i - 1] as Drill).sec).toBeGreaterThanOrEqual(MIN_GAP_SEC);
        total++;
        if (drill.answer === 'nothing') {
          decoys++;
          expect(isQuiet(s, drill.fromSec, drill.sec)).toBe(true);
        } else {
          const event = s.events.find((e) => e.day === 0 && e.revealSec === drill.sec);
          expect(event).toMatchObject({ type: drill.answer, price: drill.price });
        }
      }
    }
    expect(decoys / total).toBeGreaterThan(0.15);
    expect(decoys / total).toBeLessThan(0.35);
  });

  it('gives the same drills for the same session', () => {
    expect(planDrills(sessions[0] as SessionData)).toEqual(planDrills(session(1)));
  });
});

describe('explanations', () => {
  it('fills every number and never cites a cross', () => {
    const drills = sessions.flatMap((s) => planDrills(s));
    expect(new Set(drills.map((d) => d.answer)).size).toBe(5);
    for (const drill of drills) {
      const text = explain(drill, 0.01);
      expect(text).not.toMatch(/cross|undefined|NaN/i);
    }
  });
});

describe('practiceDrill', () => {
  it('mixes decoys and event types', () => {
    let state = 7;
    const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
    const answers = sessions.flatMap((s) =>
      Array.from({ length: 5 }, () => (practiceDrill(s, random) as Drill).answer),
    );
    expect(new Set(answers).size).toBe(5);
  });
});
