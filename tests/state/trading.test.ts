import { describe, expect, it } from 'vitest';
import { getSymbolConfig, handleRequest } from '../../src/engine';
import type { KeyValueStore } from '../../src/persistence';
import { PlaybackController } from '../../src/playback';
import { createPlaybackStore } from '../../src/state/playback';
import { createSessionStore, type Generate } from '../../src/state/session';
import { createTradingStore } from '../../src/state/trading';
import { optionChain, tradesOptions } from '../../src/trading';

const generate: Generate = async (seed, symbol, playDate) => {
  const { response } = handleRequest({ id: 1, type: 'generate', seed, symbol, playDate }, () => 0);
  if (response.type !== 'done') throw new Error('no session');
  return response;
};

function memory() {
  const data = new Map<string, unknown>();
  const storage: KeyValueStore = {
    get: async (key) => data.get(key),
    set: async (key, value) => void data.set(key, structuredClone(value)),
  };
  return { data, storage };
}

const spy = getSymbolConfig('SPY');

/** A page: its own stores over storage that outlives it. */
async function page(storage: KeyValueStore) {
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
  await trading.getState().hydrate();
  await sessions.getState().load(1);
  /** Lets market seconds pass. */
  const run = (seconds: number) => {
    ms += seconds * 1000;
    playback.getState().pause();
    playback.getState().resume();
  };
  /** Buys the call nearest the money. */
  const buy = (contracts = 1) => {
    const chain = optionChain(spy, trading.getState().underlying, trading.getState().sec);
    const strike = (chain[spy.options.strikesEachSide] as (typeof chain)[number]).strike;
    return trading.getState().open([{ type: 'call', strike, side: 1 }], contracts, {});
  };
  return { sessions, playback, trading, run, buy };
}

const equityHolds = (trading: Awaited<ReturnType<typeof page>>['trading']) => {
  const { equity, cash, positions } = trading.getState();
  expect(equity).toBe(cash + positions.reduce((sum, p) => sum + p.value * 100 * p.contracts, 0));
};

describe('trading from the screen', () => {
  it('takes orders only while a session plays, and fills them with it', async () => {
    const { playback, trading, run, buy } = await page(memory().storage);
    expect(tradesOptions(spy, trading.getState().underlying)).toBe(true);
    expect(buy()).toBe(false);
    expect(trading.getState().error).toMatch(/Start the session/);
    playback.getState().start();
    expect(buy(2)).toBe(true);
    expect(trading.getState()).toMatchObject({ live: true, contracts: 2, error: null });
    expect(trading.getState().working).toHaveLength(1);
    run(5);
    expect(trading.getState().positions).toMatchObject([{ contracts: 2 }]);
    equityHolds(trading);
    run(60);
    equityHolds(trading);
    const { positions, openPnl } = trading.getState();
    expect(openPnl).toBe(positions[0]?.pnl);
  });

  it('closes everything on Stop', async () => {
    const { playback, trading, run, buy } = await page(memory().storage);
    playback.getState().start();
    buy();
    run(30);
    playback.getState().stop();
    const state = trading.getState();
    expect(state).toMatchObject({ live: false, positions: [], openPnl: 0 });
    expect(state.runTrades).toMatchObject([{ reason: 'session_end', session: 1 }]);
    expect(state.equity).toBe(2_500_000 + state.closedPnl);
  });

  it('closes everything when another session is loaded', async () => {
    const { sessions, playback, trading, run, buy } = await page(memory().storage);
    playback.getState().start();
    buy();
    run(30);
    await sessions.getState().load(2);
    const state = trading.getState();
    expect(state).toMatchObject({ live: false, positions: [], runTrades: [] });
    expect(state.trades).toMatchObject([{ reason: 'session_end', session: 1 }]);
  });
});

describe('saving', () => {
  it('books a position left open by a reload at its last saved quote', async () => {
    const { storage } = memory();
    const first = await page(storage);
    first.playback.getState().start();
    first.buy();
    first.run(40);
    const before = first.trading.getState();
    const second = await page(storage);
    const after = second.trading.getState();
    expect(after.positions).toEqual([]);
    expect(after.trades).toMatchObject([
      { reason: 'session_end', exit: before.positions[0]?.value },
    ]);
    expect(after.cash).toBe(before.equity);
    expect(after.contracts).toBe(1);
  });

  it('exports, wipes and imports everything', async () => {
    const { storage, data } = memory();
    const first = await page(storage);
    await storage.set('settings', { layers: { strip: false } });
    first.playback.getState().start();
    first.buy(3);
    first.run(20);
    expect(() => first.trading.getState().reset(1)).not.toThrow();
    expect(first.trading.getState().error).toMatch(/Stop the session/);
    first.playback.getState().stop();
    first.trading.getState().setCommission(65);
    const backup = await first.trading.getState().exportData();
    const saved = structuredClone([...data]);

    await first.trading.getState().wipe();
    expect(data.get('trading')).toBeUndefined();
    const wiped = await page(storage);
    expect(wiped.trading.getState()).toMatchObject({ cash: 2_500_000, trades: [], contracts: 1 });

    await wiped.trading.getState().importData(backup);
    const restored = await page(storage);
    expect(restored.trading.getState()).toMatchObject({ commission: 65, contracts: 3 });
    expect(restored.trading.getState().trades).toEqual(first.trading.getState().trades);
    expect([...data].filter(([, value]) => value !== undefined)).toEqual(saved);
  });

  it('refuses a file that is not a backup, and changes nothing', async () => {
    const { storage, data } = memory();
    const { trading } = await page(storage);
    const before = structuredClone([...data]);
    await expect(trading.getState().importData('nope')).rejects.toThrow(/not JSON/);
    await expect(trading.getState().importData('{"app":"x"}')).rejects.toThrow(/backup/);
    expect([...data]).toEqual(before);
  });

  it('resets to a new balance and clears history', async () => {
    const { storage } = memory();
    const first = await page(storage);
    first.playback.getState().start();
    first.buy();
    first.run(10);
    first.playback.getState().stop();
    first.trading.getState().reset(1_000_000);
    const second = await page(storage);
    expect(second.trading.getState()).toMatchObject({
      startingBalance: 1_000_000,
      cash: 1_000_000,
      trades: [],
    });
  });
});
