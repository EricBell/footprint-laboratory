/**
 * Trading from the screen: owns the account and the run's broker, publishes a
 * copy of their state for drawing, and saves it (HANDOFF §9, §10).
 */
import { create } from 'zustand';
import { z } from 'zod';
import { getSymbolConfig, type Tick } from '../engine';
import { browserStore, type KeyValueStore } from '../persistence';
import {
  Broker,
  OrderError,
  closeSaved,
  createAccount,
  resetAccount,
  type Account,
  type Cents,
  type Exits,
  type Leg,
  type Order,
  type Position,
  type SavedPosition,
  type Trade,
} from '../trading';
import { DRILLS_KEY, SavedDrills } from '../training';
import { usePlaybackStore } from './playback';
import { useSessionStore } from './session';

const KEY = 'trading';
const SETTINGS_KEY = 'settings';
const APP = 'footprint-lab';

export interface WindowPosition {
  x: number;
  y: number;
}

export type PositionView = Position & { value: Cents; pnl: Cents };

export interface TradingView {
  /** True once the saved account has been read. */
  ready: boolean;
  /** True while orders can be sent. */
  live: boolean;
  sec: number;
  underlying: Tick;
  equity: Cents;
  cash: Cents;
  buyingPower: Cents;
  openPnl: Cents;
  closedPnl: Cents;
  startingBalance: Cents;
  commission: Cents;
  positions: PositionView[];
  working: Order[];
  /** Every saved trade, oldest first. */
  trades: Trade[];
  /** This run's trades, for the chart. */
  runTrades: Trade[];
}

export type TradingLock = 'new' | 'all' | null;

export interface TradingState extends TradingView {
  /** Set by drills: 'new' blocks new orders, 'all' every trading action. */
  lock: TradingLock;
  setLock(lock: TradingLock): void;
  /** The last order that was refused, and why. */
  error: string | null;
  windowOpen: boolean;
  windowAt: WindowPosition;
  /** The ticket's last contract count. */
  contracts: number;
  hydrate(): Promise<void>;
  open(legs: Leg[], contracts: number, options: { limit?: Cents } & Exits): boolean;
  close(positionId: number, options: { contracts?: number; limit?: Cents }): void;
  cancel(orderId: number): void;
  /** Closes a position at market, and cancels what else would close it. */
  flatten(positionId: number): void;
  flattenAll(): void;
  setExits(positionId: number, exits: Exits): void;
  /** Starts over with this balance. Not while a session is playing. */
  reset(startingBalance: Cents): void;
  setCommission(commission: Cents): void;
  setWindow(patch: { open?: boolean; at?: WindowPosition }): void;
  /** Everything stored, as JSON text. */
  exportData(): Promise<string>;
  /** Replaces everything stored; reload the page afterwards. Throws if the file is no backup. */
  importData(json: string): Promise<void>;
  wipe(): Promise<void>;
}

const cents = z.number().int();
const leg = z.object({
  type: z.enum(['call', 'put']),
  strike: z.number().int(),
  side: z.union([z.literal(1), z.literal(-1)]),
});
const position = {
  legs: z.array(leg).min(1).max(2),
  contracts: z.number().int().positive(),
  entry: z.number(),
  openedSec: z.number().int(),
  entryUnderlying: z.number().int(),
  session: z.number().optional(),
};
const Saved = z.object({
  account: z.object({
    startingBalance: cents.nonnegative(),
    cash: cents,
    commission: cents.nonnegative(),
    trades: z.array(
      z.object({
        ...position,
        exit: cents,
        pnl: cents,
        closedSec: z.number().int(),
        exitUnderlying: z.number().int(),
        reason: z.enum(['order', 'stop', 'target', 'expiry', 'session_end']),
      }),
    ),
  }),
  open: z.array(
    z.object({ ...position, value: cents, underlying: z.number().int(), sec: z.number().int() }),
  ),
  prefs: z.object({
    contracts: z.number().int().positive(),
    windowAt: z.object({ x: z.number(), y: z.number() }),
  }),
});
const Backup = z.object({
  app: z.literal(APP),
  settings: z.record(z.string(), z.unknown()),
  trading: Saved,
  drills: SavedDrills.optional(),
});

export function createTradingStore(
  sessions: Pick<typeof useSessionStore, 'getState' | 'subscribe'>,
  playback: Pick<typeof usePlaybackStore, 'getState'>,
  storage: KeyValueStore,
) {
  const account: Account = createAccount();
  let broker: Broker | null = null;
  const told = new WeakSet<Order>();
  /** True while the broker's run is playing or paused. */
  let live = false;
  const warn = (error: unknown) => console.warn('Trading is not being saved:', error);

  const store = create<TradingState>()((set, get) => {
    const view = (): Omit<TradingView, 'ready'> => {
      const session = sessions.getState().session;
      const history = session?.tape.last.get(-1);
      const positions = (broker?.positions ?? []).map((p) => ({
        ...p,
        value: (broker as Broker).quote(p.legs).bid,
        pnl: (broker as Broker).openPnl(p),
      }));
      return {
        live,
        sec: broker ? Math.max(0, playback.getState().sec) : 0,
        underlying: broker?.underlying ?? history?.[history.length - 1] ?? 0,
        equity: broker?.equity ?? account.cash,
        cash: account.cash,
        buyingPower: broker?.buyingPower ?? account.cash,
        openPnl: positions.reduce((sum, p) => sum + p.pnl, 0),
        closedPnl: account.trades.reduce((sum, t) => sum + t.pnl, 0),
        startingBalance: account.startingBalance,
        commission: account.commission,
        positions,
        working: (broker?.orders ?? [])
          .filter((o) => o.status === 'working')
          .map((o) => ({ ...o })),
        trades: [...account.trades],
        runTrades: [...(broker?.closed ?? [])],
      };
    };

    const snapshot = () => ({
      account,
      open: broker?.saved() ?? ([] as SavedPosition[]),
      prefs: { contracts: get().contracts, windowAt: get().windowAt },
    });

    /** Draws and saves the present state. */
    const publish = () => {
      if (!get().ready) return;
      // A refusal at the fill price is told once.
      const rejected = broker?.orders.find((o) => o.status === 'rejected' && !told.has(o));
      if (rejected) told.add(rejected);
      set({ ...view(), ...(rejected?.message ? { error: rejected.message } : {}) });
      storage.set(KEY, snapshot()).catch(warn);
    };

    /** Runs a broker action, keeping a refusal to show. */
    const act = (action: (broker: Broker) => void, opens = false): boolean => {
      const { lock } = get();
      if (lock === 'all' || (lock === 'new' && opens)) {
        set({
          error: lock === 'all' ? 'Trading is off during practice' : 'Answer the drill first',
        });
        return false;
      }
      if (!broker) {
        set({ error: 'Start the session first' });
        return false;
      }
      try {
        action(broker);
        set({ error: null });
        publish();
        return true;
      } catch (error) {
        if (!(error instanceof OrderError)) throw error;
        set({ error: error.message });
        return false;
      }
    };

    const idle = () => {
      if (!live) return true;
      set({ error: 'Stop the session first' });
      return false;
    };

    playback.getState().onRun((controller) => {
      const { session } = sessions.getState();
      if (!session || !get().ready) return;
      broker = new Broker(session.tape, getSymbolConfig(session.symbol), account, 0, session.seed);
      live = true;
      set({ error: null });
      controller.subscribe('fills', broker);
      controller.subscribe('view', {
        onTick: publish,
        onState: (state) => {
          live = state === 'running' || state === 'paused';
          publish();
        },
      });
    });

    return {
      ready: false,
      ...view(),
      lock: null,
      setLock: (lock) => set({ lock, error: null }),
      error: null,
      windowOpen: false,
      windowAt: { x: 60, y: 110 },
      contracts: 1,

      async hydrate() {
        if (get().ready) return;
        let saved: unknown;
        try {
          saved = await storage.get(KEY);
        } catch (error) {
          warn(error);
        }
        if (get().ready) return;
        const parsed = Saved.safeParse(saved);
        if (parsed.success) {
          Object.assign(account, parsed.data.account);
          // Left open by a reload or a closed tab.
          closeSaved(account, parsed.data.open);
          set(parsed.data.prefs);
        } else if (saved !== undefined) {
          console.warn('The saved account could not be read; starting fresh.', parsed.error);
        }
        set({ ready: true });
        publish();
      },

      open: (legs, contracts, options) =>
        act((b) => {
          b.open(legs, contracts, options);
          set({ contracts });
        }, true),
      close: (id, options) => void act((b) => void b.close(id, options)),
      cancel: (id) => void act((b) => b.cancel(id)),
      flatten: (id) => void act((b) => b.flatten(id)),
      flattenAll: () => void act((b) => b.flattenAll()),
      setExits: (id, exits) => void act((b) => b.setExits(id, exits)),

      reset(startingBalance) {
        if (!idle()) return;
        resetAccount(account, startingBalance);
        broker = null;
        set({ error: null });
        publish();
      },
      setCommission(commission) {
        account.commission = commission;
        publish();
      },
      setWindow({ open, at }) {
        if (open !== undefined) set({ windowOpen: open });
        if (at) {
          set({ windowAt: at });
          publish();
        }
      },

      async exportData() {
        const settings = (await storage.get(SETTINGS_KEY)) ?? {};
        const drills = await storage.get(DRILLS_KEY);
        return JSON.stringify({ app: APP, settings, trading: snapshot(), drills }, null, 2);
      },
      async importData(json) {
        if (!idle()) throw new Error('Stop the session first');
        let data: unknown;
        try {
          data = JSON.parse(json);
        } catch {
          throw new Error('That file is not JSON');
        }
        const parsed = Backup.safeParse(data);
        if (!parsed.success) throw new Error('That file is not a Footprint Lab backup');
        // Nothing more is saved over it before the page reloads.
        set({ ready: false });
        await storage.set(SETTINGS_KEY, parsed.data.settings);
        await storage.set(KEY, parsed.data.trading);
        await storage.set(DRILLS_KEY, parsed.data.drills);
      },
      async wipe() {
        if (!idle()) return;
        set({ ready: false });
        await storage.set(SETTINGS_KEY, undefined);
        await storage.set(KEY, undefined);
        await storage.set(DRILLS_KEY, undefined);
      },
    };
  });

  // Another session: its price replaces the old one on the chain.
  sessions.subscribe((next, previous) => {
    if (next.session === previous.session) return;
    broker = null;
    live = false;
    const { ready } = store.getState();
    if (!ready) return;
    const history = next.session?.tape.last.get(-1);
    store.setState({
      live,
      sec: 0,
      underlying: history?.[history.length - 1] ?? 0,
      positions: [],
      working: [],
      runTrades: [],
      openPnl: 0,
      equity: account.cash,
      buyingPower: account.cash,
      error: null,
    });
  });

  return store;
}

export const useTradingStore = createTradingStore(useSessionStore, usePlaybackStore, browserStore);
