/**
 * Messages between the main thread and the engine worker, and the handler the
 * worker runs. Kept apart from worker.ts so it can be tested without a Worker.
 */
import { generateSession, type SessionData } from './generator';
import { getSymbolConfig } from './symbols';

export interface GenerateRequest {
  type: 'generate';
  /** Matches a response to its request. */
  id: number;
  seed: number;
  symbol: string;
  playDate: string;
}

export type WorkerRequest = GenerateRequest;

export type WorkerResponse =
  | { type: 'done'; id: number; session: SessionData; generationMs: number }
  | { type: 'error'; id: number; message: string };

/**
 * The session's array buffers, so `postMessage` can move them to the main thread
 * instead of copying them.
 */
export function sessionTransferList(session: SessionData): ArrayBuffer[] {
  const { day, sec, price, bidVol, askVol, secIndex, last } = session.tape;
  const arrays = [day, sec, price, bidVol, askVol, ...secIndex.values(), ...last.values()];
  return arrays.map((a) => a.buffer as ArrayBuffer);
}

export function handleRequest(
  request: WorkerRequest,
  now: () => number,
): { response: WorkerResponse; transfer: ArrayBuffer[] } {
  const { id, seed, symbol, playDate } = request;
  try {
    const started = now();
    const session = generateSession(seed, getSymbolConfig(symbol), playDate);
    return {
      response: { type: 'done', id, session, generationMs: now() - started },
      transfer: sessionTransferList(session),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { response: { type: 'error', id, message }, transfer: [] };
  }
}
