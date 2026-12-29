/** Main-thread side of the engine worker: a promise per generated session. */
import type { SessionData, WorkerRequest, WorkerResponse } from '../engine';

export interface GeneratedSession {
  session: SessionData;
  generationMs: number;
}

/** The parts of `Worker` the client uses, so tests can pass a fake. */
export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  terminate(): void;
}

interface Pending {
  resolve(result: GeneratedSession): void;
  reject(error: Error): void;
}

export function createSessionClient(createWorker: () => WorkerLike) {
  let worker: WorkerLike | null = null;
  let nextId = 1;
  const pending = new Map<number, Pending>();

  function start(): WorkerLike {
    const w = createWorker();
    w.onmessage = ({ data }) => {
      const request = pending.get(data.id);
      if (!request) return;
      pending.delete(data.id);
      if (data.type === 'done') {
        request.resolve({ session: data.session, generationMs: data.generationMs });
      } else {
        request.reject(new Error(data.message));
      }
    };
    // The worker itself failed (e.g. it couldn't load): fail everything and
    // start a fresh one next time.
    w.onerror = (event) => {
      const error = new Error(`Engine worker failed: ${event.message || 'could not start'}`);
      for (const request of pending.values()) request.reject(error);
      pending.clear();
      w.terminate();
      worker = null;
    };
    return w;
  }

  return {
    generateSession(seed: number, symbol: string, playDate: string): Promise<GeneratedSession> {
      worker ??= start();
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker?.postMessage({ type: 'generate', id, seed, symbol, playDate });
      });
    },
  };
}

const client = createSessionClient(
  () => new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' }),
);

export const generateSession = client.generateSession;
