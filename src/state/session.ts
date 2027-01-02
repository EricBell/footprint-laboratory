/** The loaded session and the state of generating one. */
import { create } from 'zustand';
import type { SessionData } from '../engine';
import { generateSession, type GeneratedSession } from './sessionClient';

export type Generate = (
  seed: number,
  symbol: string,
  playDate: string,
) => Promise<GeneratedSession>;

export interface SessionState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  /** The last session number asked for. */
  seed: number;
  symbol: string;
  session: SessionData | null;
  generationMs: number | null;
  error: string | null;
  load(seed: number): Promise<void>;
}

/** Today's local date as YYYY-MM-DD. It only labels the session's days. */
export function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function createSessionStore(generate: Generate) {
  // Only the newest request may update the store.
  let latest = 0;
  return create<SessionState>()((set, get) => ({
    status: 'idle',
    seed: 1,
    symbol: 'SPY',
    session: null,
    generationMs: null,
    error: null,
    async load(seed) {
      const request = ++latest;
      set({ status: 'loading', seed, error: null });
      try {
        const { session, generationMs } = await generate(seed, get().symbol, today());
        if (request === latest) set({ status: 'ready', session, generationMs });
      } catch (error) {
        if (request !== latest) return;
        const message = error instanceof Error ? error.message : String(error);
        set({ status: 'error', error: message });
      }
    },
  }));
}

export const useSessionStore = createSessionStore(generateSession);
