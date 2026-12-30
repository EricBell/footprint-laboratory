import { describe, expect, it } from 'vitest';
import { handleRequest } from '../../src/engine';
import { PlaybackController } from '../../src/playback';
import { createPlaybackStore } from '../../src/state/playback';
import { createSessionStore, type Generate } from '../../src/state/session';

const generate: Generate = async (seed, symbol, playDate) => {
  const { response } = handleRequest({ id: 1, type: 'generate', seed, symbol, playDate }, () => 0);
  if (response.type !== 'done') throw new Error('no session');
  return response;
};

async function setup() {
  let ms = 0;
  const sessions = createSessionStore(generate);
  const store = createPlaybackStore(
    sessions,
    () =>
      new PlaybackController({
        now: () => ms,
        setTimer: () => null,
        clearTimer: () => {},
        visibility: null,
      }),
  );
  return {
    sessions,
    store,
    /** Moves the wall clock; pause, resume and stop catch up with it. */
    jump: (by: number) => void (ms += by),
  };
}

describe('playback store', () => {
  it('does not start before a session is loaded', async () => {
    const { store } = await setup();
    store.getState().start();
    expect(store.getState()).toMatchObject({ state: 'idle', sec: -1 });
  });

  it('follows the controller through start, pause, resume and stop', async () => {
    const { sessions, store, jump } = await setup();
    await sessions.getState().load(1);
    store.getState().start();
    expect(store.getState()).toMatchObject({ state: 'running', sec: 0 });
    jump(5000);
    store.getState().pause();
    expect(store.getState()).toMatchObject({ state: 'paused', sec: 5 });
    jump(60_000);
    store.getState().resume();
    jump(2000);
    store.getState().stop();
    expect(store.getState()).toMatchObject({ state: 'ended', sec: 7 });
  });

  it('starts the same session again from the open after a stop', async () => {
    const { sessions, store, jump } = await setup();
    await sessions.getState().load(1);
    store.getState().start();
    jump(9000);
    store.getState().stop();
    store.getState().start();
    expect(store.getState()).toMatchObject({ state: 'running', sec: 0 });
  });

  it('drops the run when another session is loaded', async () => {
    const { sessions, store, jump } = await setup();
    await sessions.getState().load(1);
    store.getState().start();
    jump(9000);
    const loading = sessions.getState().load(2);
    expect(store.getState()).toMatchObject({ state: 'idle', sec: -1 });
    await loading;
    expect(store.getState()).toMatchObject({ state: 'idle', sec: -1 });
  });
});
