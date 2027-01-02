import { describe, expect, it } from 'vitest';
import { handleRequest, type SessionData } from '../../src/engine';
import type { KeyValueStore } from '../../src/persistence';
import { PlaybackController } from '../../src/playback';
import { createDrillStore, type ActiveDrill } from '../../src/state/drills';
import { createPlaybackStore } from '../../src/state/playback';
import { createSessionStore, type Generate } from '../../src/state/session';
import { createTradingStore } from '../../src/state/trading';
import { planDrills, type Drill } from '../../src/training';

const generate: Generate = async (seed, symbol, playDate) => {
  const { response } = handleRequest({ id: 1, type: 'generate', seed, symbol, playDate }, () => 0);
  if (response.type !== 'done') throw new Error('no session');
  return response;
};

function memory(): KeyValueStore {
  const values = new Map<string, unknown>();
  return {
    get: async (key) => structuredClone(values.get(key)),
    set: async (key, value) => void values.set(key, structuredClone(value)),
  };
}

async function setup(storage = memory()) {
  let ms = 0;
  const sessions = createSessionStore(generate);
  const playback = createPlaybackStore(
    sessions,
    () =>
      new PlaybackController({
        now: () => ms,
        setTimer: () => null,
        clearTimer: () => {},
        visibility: null,
      }),
  );
  const trading = createTradingStore(sessions, playback, storage);
  const drills = createDrillStore(sessions, playback, trading, storage, generate);
  await trading.getState().hydrate();
  await drills.getState().hydrate();
  await sessions.getState().load(1);
  const plan = planDrills(sessions.getState().session as SessionData);
  return { sessions, playback, trading, drills, storage, plan, jump: (by: number) => (ms += by) };
}

describe('scheduled drills', () => {
  it('stops on the exact second, however far the clock has run, and resumes', async () => {
    const { playback, drills, trading, plan, jump } = await setup();
    drills.getState().setEnabled(true);
    playback.getState().start();
    jump(23_000_000);
    playback.getState().pause();
    const [first, second] = plan as [Drill, Drill];
    expect(playback.getState()).toMatchObject({ state: 'paused', sec: first.sec });
    expect(drills.getState().current?.drill).toEqual(first);
    expect(trading.getState().lock).toBe('new');

    // Unanswered, it can't be closed.
    drills.getState().close();
    expect(drills.getState().current).not.toBeNull();

    drills.getState().answer(first.answer);
    expect(trading.getState().lock).toBeNull();
    jump(60_000);
    drills.getState().close();
    expect(playback.getState()).toMatchObject({ state: 'running', sec: first.sec });
    jump(23_000_000);
    playback.getState().pause();
    expect(playback.getState().sec).toBe(second.sec);
  });

  it('does not stop with drills off', async () => {
    const { playback, drills, plan, jump } = await setup();
    playback.getState().start();
    jump(((plan[0] as Drill).sec + 100) * 1000);
    playback.getState().pause();
    expect(playback.getState().sec).toBe((plan[0] as Drill).sec + 100);
    expect(drills.getState().current).toBeNull();
  });

  it('keeps the answers and the switch', async () => {
    const first = await setup();
    first.drills.getState().setEnabled(true);
    first.playback.getState().start();
    first.jump(23_000_000);
    first.playback.getState().pause();
    first.drills.getState().answer('nothing');
    const again = await setup(first.storage);
    expect(again.drills.getState().enabled).toBe(true);
    expect(again.drills.getState().records).toMatchObject([{ seed: 1, chosen: 'nothing' }]);
    expect(JSON.parse(await again.trading.getState().exportData()).drills.records).toHaveLength(1);
  });
});

describe('practice drills', () => {
  it('runs one after another without touching the live session', async () => {
    const { sessions, playback, drills, trading, jump } = await setup();
    playback.getState().start();
    jump(100_000);
    const live = sessions.getState().session;
    for (let i = 0; i < 3; i++) {
      await drills.getState().practice();
      const current = drills.getState().current as ActiveDrill;
      expect(current.mode).toBe('practice');
      expect(current.session.seed).not.toBe(1);
      expect(trading.getState().lock).toBe('all');
      drills.getState().answer(current.drill.answer);
    }
    drills.getState().close();
    expect(drills.getState().records).toHaveLength(3);
    expect(sessions.getState().session).toBe(live);
    expect(playback.getState()).toMatchObject({ state: 'paused', sec: 100 });
    expect(trading.getState().lock).toBeNull();
  });

  it('is dropped if the session changes while it loads', async () => {
    const { sessions, drills } = await setup();
    const pending = drills.getState().practice();
    await sessions.getState().load(2);
    await pending;
    expect(drills.getState()).toMatchObject({ current: null, loading: false });
  });
});
