/**
 * Playback of the loaded session: owns the controller and publishes how far the
 * session has been revealed. Loading a session ends the current run.
 */
import { create } from 'zustand';
import { PlaybackController, type PlaybackState, type Speed } from '../playback';
import { useSessionStore } from './session';

export interface PlaybackStore {
  state: PlaybackState;
  /** Last revealed second of the session day; -1 before the start. */
  sec: number;
  /** Kept for later runs and sessions; a page reload goes back to 1. */
  speed: Speed;
  setSpeed(speed: Speed): void;
  /** Starts at 09:30. After an ended run it starts the same session again. */
  start(): void;
  pause(): void;
  resume(): void;
  stop(): void;
  /** Plays on to `sec` at once and pauses there, starting first if need be. */
  jumpTo(sec: number): void;
  /**
   * Called with each new run's controller before it starts, to subscribe to it.
   * The run ends (`onState`) when it is stopped or another session is loaded.
   */
  onRun(listener: (controller: PlaybackController) => void): () => void;
}

export function createPlaybackStore(
  sessions: Pick<typeof useSessionStore, 'getState' | 'subscribe'>,
  createController: (speed: Speed) => PlaybackController = (speed) =>
    new PlaybackController({ speed }),
) {
  let controller: PlaybackController | null = null;
  let unsubscribe = () => {};
  const runListeners = new Set<(controller: PlaybackController) => void>();

  /** Drops the current run without it reporting back. */
  const discard = () => {
    unsubscribe();
    controller?.stop();
    controller = null;
  };

  const store = create<PlaybackStore>()((set, get) => ({
    state: 'idle',
    sec: -1,
    speed: 1,
    setSpeed(speed) {
      set({ speed });
      controller?.setSpeed(speed);
    },
    start() {
      const { state } = get();
      if (state === 'running' || state === 'paused') return;
      if (sessions.getState().status !== 'ready') return;
      discard();
      set({ sec: -1 });
      controller = createController(get().speed);
      unsubscribe = controller.subscribe('view', {
        onTick: (sec) => set({ sec }),
        onState: (next) => set({ state: next }),
      });
      for (const listener of runListeners) listener(controller);
      controller.start();
    },
    onRun(listener) {
      runListeners.add(listener);
      return () => void runListeners.delete(listener);
    },
    pause: () => controller?.pause(),
    resume: () => controller?.resume(),
    stop: () => controller?.stop(),
    jumpTo(sec) {
      const { state } = get();
      if (state === 'idle' || state === 'ended') get().start();
      controller?.jumpTo(sec);
    },
  }));

  sessions.subscribe((next, previous) => {
    const loading = next.status === 'loading' && previous.status !== 'loading';
    if (!loading && next.session === previous.session) return;
    discard();
    store.setState({ state: 'idle', sec: -1 });
  });

  return store;
}

export const usePlaybackStore = createPlaybackStore(useSessionStore);
