/**
 * Session history and replay (HANDOFF §11): records each finished run, and
 * plays one again on its own clock while the live session waits.
 */
import { create } from 'zustand';
import type { SessionData } from '../engine';
import { browserStore, type KeyValueStore } from '../persistence';
import { PlaybackController, type Speed } from '../playback';
import { HISTORY_KEY, MAX_RECORDS, SavedHistory, marks, type SessionRecord } from '../training';
import { useDrillStore } from './drills';
import { createPlaybackStore, usePlaybackStore } from './playback';
import { createSessionStore, useSessionStore, type Generate } from './session';
import { generateSession } from './sessionClient';
import { useTradingStore } from './trading';

export interface Replay {
  record: SessionRecord;
  session: SessionData;
}

export interface HistoryState {
  /** Newest first. */
  records: SessionRecord[];
  replay: Replay | null;
  /** True while a replay's session is being made. */
  loading: boolean;
  error: string | null;
  hydrate(): Promise<void>;
  open(id: number): Promise<void>;
  /** Back to the live session, which stays paused. */
  close(): void;
  nextMark(): void;
}

type Controller = (speed: Speed, endSec: number) => PlaybackController;

export function createHistoryStore(
  sessions: Pick<typeof useSessionStore, 'getState' | 'subscribe'>,
  playback: Pick<typeof usePlaybackStore, 'getState'>,
  trading: Pick<typeof useTradingStore, 'getState' | 'subscribe'>,
  drills: Pick<typeof useDrillStore, 'getState' | 'subscribe'>,
  storage: KeyValueStore,
  generate: Generate,
  createController: Controller = (speed, endSec) => new PlaybackController({ speed, endSec }),
) {
  const warn = (error: unknown) => console.warn('History is not being saved:', error);
  let latest = 0;
  let hydration: Promise<void> | null = null;
  /** The scheduled drills answered in the run being played. */
  let answers: SessionRecord['answers'] = [];

  // The replay has a session and a clock of its own, which nothing else follows.
  const replaying = createSessionStore(generate);
  const clock = createPlaybackStore(replaying, (speed) =>
    createController(speed, store.getState().replay?.record.endSec ?? 0),
  );

  const store = create<HistoryState>()((set, get) => {
    const save = (records: SessionRecord[]) => {
      set({ records });
      storage.set(HISTORY_KEY, records).catch(warn);
    };

    playback.getState().onRun((controller) => {
      const { session } = sessions.getState();
      if (!session) return;
      answers = [];
      // After trading, which has closed what was open by now.
      controller.subscribe('view', {
        onState: (state) => {
          if (state !== 'ended') return;
          const record: SessionRecord = {
            id: Math.max(Date.now(), (get().records[0]?.id ?? 0) + 1),
            seed: session.seed,
            symbol: session.symbol,
            date: session.days.at(-1)?.date ?? '',
            generatorVersion: session.generatorVersion,
            endSec: controller.lastSec,
            trades: [...trading.getState().runTrades],
            answers,
          };
          save([record, ...get().records].slice(0, MAX_RECORDS));
        },
      });
    });

    return {
      records: [],
      replay: null,
      loading: false,
      error: null,

      hydrate() {
        hydration ??= (async () => {
          try {
            const saved = SavedHistory.safeParse(await storage.get(HISTORY_KEY));
            // Anything recorded while reading stays in front.
            if (saved.success) set({ records: [...get().records, ...saved.data] });
          } catch (error) {
            warn(error);
          }
        })();
        return hydration;
      },

      async open(id) {
        const record = get().records.find((r) => r.id === id);
        const drill = drills.getState();
        if (!record || get().loading || drill.current || drill.loading) return;
        const request = ++latest;
        playback.getState().pause();
        trading.getState().setLock('all');
        set({ loading: true, error: null });
        try {
          const { session } = await generate(record.seed, record.symbol, record.date);
          if (request !== latest) return;
          set({ loading: false, replay: { record, session } });
          replaying.setState({ status: 'ready', session });
        } catch (error) {
          if (request !== latest) return;
          trading.getState().setLock(null);
          const message = error instanceof Error ? error.message : String(error);
          set({ loading: false, error: message });
        }
      },

      close() {
        latest++;
        const { replay, loading } = get();
        if (!replay && !loading) return;
        replaying.setState({ status: 'idle', session: null });
        trading.getState().setLock(null);
        set({ replay: null, loading: false });
      },

      nextMark() {
        const { replay } = get();
        if (!replay) return;
        const events = replay.session.events.filter((e) => e.day === 0).map((e) => e.revealSec);
        const { sec } = clock.getState();
        const next = marks(replay.record, events).find((mark) => mark > sec);
        if (next !== undefined) clock.getState().jumpTo(next);
      },
    };
  });

  drills.subscribe(({ current }, previous) => {
    if (current?.mode !== 'scheduled' || current.chosen === null) return;
    if (previous.current && previous.current.chosen !== null) return;
    const { sec, price, answer } = current.drill;
    answers.push({ sec, price, answer, chosen: current.chosen });
  });

  trading.subscribe((next, previous) => {
    if (next.resets === previous.resets) return;
    store.setState({ records: [] });
    storage.set(HISTORY_KEY, []).catch(warn);
  });

  sessions.subscribe((next, previous) => {
    if (next.session !== previous.session) store.getState().close();
  });

  return { store, clock };
}

const history = createHistoryStore(
  useSessionStore,
  usePlaybackStore,
  useTradingStore,
  useDrillStore,
  browserStore,
  generateSession,
);
export const useHistoryStore = history.store;
export const useReplayStore = history.clock;
