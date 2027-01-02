import { describe, expect, it } from 'vitest';
import { handleRequest } from '../../src/engine';
import type { KeyValueStore } from '../../src/persistence';
import type { SessionRecord } from '../../src/training';
import { PlaybackController, type ControllerOptions } from '../../src/playback';
import { createDrillStore } from '../../src/state/drills';
import { createHistoryStore } from '../../src/state/history';
import { createPlaybackStore } from '../../src/state/playback';
import { createSessionStore, type Generate } from '../../src/state/session';
import { createTradingStore } from '../../src/state/trading';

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
  const manual: ControllerOptions = {
    now: () => ms,
    setTimer: () => null,
    clearTimer: () => {},
    visibility: null,
  };
  const sessions = createSessionStore(generate);
  const playback = createPlaybackStore(sessions, () => new PlaybackController(manual));
  const trading = createTradingStore(sessions, playback, storage);
  const drills = createDrillStore(sessions, playback, trading, storage, generate);
  const history = createHistoryStore(
    sessions,
    playback,
    trading,
    drills,
    storage,
    generate,
    (speed, endSec) => new PlaybackController({ ...manual, speed, endSec }),
  );
  await trading.getState().hydrate();
  await drills.getState().hydrate();
  await history.store.getState().hydrate();
  await sessions.getState().load(1);
  return {
    sessions,
    playback,
    trading,
    drills,
    history,
    storage,
    jump: (by: number) => (ms += by),
  };
}

/** Plays a run with a drill answered and a trade closed by Stop. */
async function played() {
  const page = await setup();
  const { playback, trading, drills, jump } = page;
  drills.getState().setEnabled(true);
  playback.getState().start();
  jump(5000);
  playback.getState().pause();
  const strike = Math.round(trading.getState().underlying / 100) * 100;
  expect(trading.getState().open([{ type: 'call', strike, side: 1 }], 1, {})).toBe(true);
  playback.getState().resume();
  jump(23_000_000);
  playback.getState().pause();
  drills.getState().answer('nothing');
  drills.getState().close();
  jump(30_000);
  playback.getState().stop();
  return page;
}

describe('session history', () => {
  it('records a run when it is stopped, and keeps it', async () => {
    const page = await played();
    const [record] = page.history.store.getState().records;
    expect(record).toMatchObject({ seed: 1, answers: [{ chosen: 'nothing' }] });
    expect(record?.endSec).toBe(page.playback.getState().sec);
    expect(record?.trades).toMatchObject([{ reason: 'session_end' }]);
    const again = await setup(page.storage);
    expect(again.history.store.getState().records).toEqual([record]);
    expect(JSON.parse(await again.trading.getState().exportData()).history).toHaveLength(1);
  });

  it('is cleared by an account reset', async () => {
    const { history, trading } = await played();
    trading.getState().reset(1_000_000);
    expect(history.store.getState().records).toEqual([]);
  });

  it('replays up to where the run stopped, changing nothing else', async () => {
    const { history, playback, trading, drills } = await played();
    const { records } = history.store.getState();
    const record = records[0] as SessionRecord;
    const cash = trading.getState().cash;
    const answered = drills.getState().records.length;
    await history.store.getState().open(record.id);
    expect(trading.getState().lock).toBe('all');

    const seen = [];
    for (let i = 0; i < 50 && history.clock.getState().state !== 'ended'; i++) {
      history.store.getState().nextMark();
      seen.push(history.clock.getState().sec);
      if (history.clock.getState().sec === record.endSec) break;
    }
    expect(seen).toContain(record.answers[0]?.sec);
    expect(seen).toContain(record.trades[0]?.openedSec);
    expect(Math.max(...seen)).toBe(record.endSec);
    expect(drills.getState().current).toBeNull();

    history.store.getState().close();
    expect(trading.getState()).toMatchObject({ lock: null, cash });
    expect(history.store.getState().records).toBe(records);
    expect(drills.getState().records).toHaveLength(answered);
    expect(playback.getState().state).toBe('ended');
  });
});
