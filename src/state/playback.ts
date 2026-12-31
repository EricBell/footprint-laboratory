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
}

export function createPlaybackStore(
  sessions: Pick<typeof useSessionStore, 'getState' | 'subscribe'>,
  createController: (speed: Speed) => PlaybackController = (speed) =>
    new PlaybackController({ speed }),
) {
  let controller: PlaybackController | null = null;
  let unsubscribe = () => {};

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
      controller.start();
    },
    pause: () => controller?.pause(),
    resume: () => controller?.resume(),
    stop: () => controller?.stop(),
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
