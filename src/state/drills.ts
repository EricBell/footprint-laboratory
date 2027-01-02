/**
 * Drills (HANDOFF §11): pauses the live session at its scheduled moments, serves
 * practice drills from other sessions, and saves the answers.
 */
import { create } from 'zustand';
import type { SessionData } from '../engine';
import { browserStore, type KeyValueStore } from '../persistence';
import {
  DRILLS_KEY,
  SavedDrills,
  planDrills,
  practiceDrill,
  type Answer,
  type Drill,
  type DrillRecord,
} from '../training';
import { usePlaybackStore } from './playback';
import { today, useSessionStore, type Generate } from './session';
import { generateSession } from './sessionClient';
import { useTradingStore } from './trading';

export interface ActiveDrill {
  mode: DrillRecord['mode'];
  /** The session asked about: the live one, or one made for practice. */
  session: SessionData;
  drill: Drill;
  /** Null until answered. */
  chosen: Answer | null;
}

export interface DrillState {
  /** Scheduled drills in the live session. */
  enabled: boolean;
  records: DrillRecord[];
  current: ActiveDrill | null;
  /** True while a practice session is being made. */
  loading: boolean;
  error: string | null;
  hydrate(): Promise<void>;
  setEnabled(enabled: boolean): void;
  /** A practice drill now, or the next one. */
  practice(): Promise<void>;
  answer(chosen: Answer): void;
  /** After a scheduled drill: resumes. From practice: back to the session, still paused. */
  close(): void;
}

export function createDrillStore(
  sessions: Pick<typeof useSessionStore, 'getState' | 'subscribe'>,
  playback: Pick<typeof usePlaybackStore, 'getState'>,
  trading: Pick<typeof useTradingStore, 'getState'>,
  storage: KeyValueStore,
  generate: Generate,
  random: () => number = Math.random,
) {
  const warn = (error: unknown) => console.warn('Drills are not being saved:', error);
  /** Only the newest practice request may show its drill. */
  let latest = 0;
  let hydrated = false;

  const store = create<DrillState>()((set, get) => {
    const save = () => {
      const { enabled, records } = get();
      storage.set(DRILLS_KEY, { enabled, records }).catch(warn);
    };

    playback.getState().onRun((controller) => {
      const { session } = sessions.getState();
      if (!session) return;
      const plan = new Map(planDrills(session).map((drill) => [drill.sec, drill]));
      controller.subscribe('drills', {
        onSecond: (sec) => {
          const drill = plan.get(sec);
          if (!drill || !get().enabled || get().current) return;
          controller.hold();
          set({ current: { mode: 'scheduled', session, drill, chosen: null } });
        },
        onState: (state) => {
          if (state === 'ended' && get().current?.mode === 'scheduled') set({ current: null });
        },
      });
    });

    return {
      enabled: false,
      records: [],
      current: null,
      loading: false,
      error: null,

      async hydrate() {
        if (hydrated) return;
        hydrated = true;
        try {
          const saved = SavedDrills.safeParse(await storage.get(DRILLS_KEY));
          if (saved.success) set(saved.data);
        } catch (error) {
          warn(error);
        }
      },
      setEnabled(enabled) {
        set({ enabled });
        save();
      },

      async practice() {
        const { current, loading } = get();
        // A scheduled drill is finished first.
        if (loading || current?.mode === 'scheduled') return;
        const request = ++latest;
        playback.getState().pause();
        set({ loading: true, error: null });
        try {
          const { seed: live, symbol } = sessions.getState();
          let seed = live;
          while (seed === live) seed = 1 + Math.floor(random() * 999_999);
          const { session } = await generate(seed, symbol, today());
          if (request !== latest) return;
          const drill = practiceDrill(session, random);
          if (!drill) throw new Error('That session had nothing to ask about. Try again.');
          set({ loading: false, current: { mode: 'practice', session, drill, chosen: null } });
        } catch (error) {
          if (request !== latest) return;
          const message = error instanceof Error ? error.message : String(error);
          set({ loading: false, error: message });
        }
      },

      answer(chosen) {
        const { current, records } = get();
        if (!current || current.chosen !== null) return;
        const { mode, session, drill } = current;
        const record = { mode, seed: session.seed, sec: drill.sec, answer: drill.answer, chosen };
        // Playing a session again doesn't replace a scheduled drill's first answer.
        const repeat =
          mode === 'scheduled' &&
          records.some((r) => r.mode === mode && r.seed === record.seed && r.sec === record.sec);
        set({
          current: { ...current, chosen },
          records: repeat ? records : [...records, record],
        });
        save();
      },

      close() {
        const { current } = get();
        if (!current) return;
        if (current.mode === 'scheduled') {
          if (current.chosen === null) return;
          set({ current: null });
          playback.getState().resume();
          return;
        }
        latest++;
        set({ current: null, loading: false, error: null });
      },
    };
  });

  // No new orders with a question open, and none at all from a practice view.
  store.subscribe(({ current, loading }, previous) => {
    if (current === previous.current && loading === previous.loading) return;
    const lock =
      loading || current?.mode === 'practice'
        ? 'all'
        : current && current.chosen === null
          ? 'new'
          : null;
    if (trading.getState().lock !== lock) trading.getState().setLock(lock);
  });

  sessions.subscribe((next, previous) => {
    const loading = next.status === 'loading' && previous.status !== 'loading';
    if (!loading && next.session === previous.session) return;
    latest++;
    store.setState({ current: null, loading: false, error: null });
  });

  return store;
}

export const useDrillStore = createDrillStore(
  useSessionStore,
  usePlaybackStore,
  useTradingStore,
  browserStore,
  generateSession,
);
