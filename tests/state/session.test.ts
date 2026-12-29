import { describe, expect, it } from 'vitest';
import { handleRequest, type WorkerRequest } from '../../src/engine';
import { createSessionStore, type Generate } from '../../src/state/session';
import { createSessionClient, type WorkerLike } from '../../src/state/sessionClient';

/** Runs the real handler, answering only when told to. */
class FakeWorker implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;
  onerror: WorkerLike['onerror'] = null;
  requests: WorkerRequest[] = [];
  terminated = false;
  postMessage(message: WorkerRequest) {
    this.requests.push(message);
  }
  answer(index: number) {
    const { response } = handleRequest(this.requests[index] as WorkerRequest, () => 0);
    this.onmessage?.({ data: response } as MessageEvent);
  }
  terminate() {
    this.terminated = true;
  }
}

function setup() {
  const workers: FakeWorker[] = [];
  const client = createSessionClient(() => {
    const w = new FakeWorker();
    workers.push(w);
    return w;
  });
  return { workers, client, store: createSessionStore(client.generateSession) };
}

describe('session client', () => {
  it('uses one worker and matches answers to requests in any order', async () => {
    const { workers, client } = setup();
    const a = client.generateSession(1, 'SPY', '2026-12-29');
    const b = client.generateSession(2, 'SPY', '2026-12-29');
    expect(workers).toHaveLength(1);
    workers[0]?.answer(1);
    workers[0]?.answer(0);
    expect((await a).session.seed).toBe(1);
    expect((await b).session.seed).toBe(2);
  });

  it('fails pending requests if the worker crashes, then starts a new one', async () => {
    const { workers, client } = setup();
    const a = client.generateSession(1, 'SPY', '2026-12-29');
    workers[0]?.onerror?.({ message: 'boom' } as ErrorEvent);
    await expect(a).rejects.toThrow('Engine worker failed: boom');
    expect(workers[0]?.terminated).toBe(true);
    void client.generateSession(1, 'SPY', '2026-12-29');
    expect(workers).toHaveLength(2);
  });
});

describe('session store', () => {
  it('goes from loading to ready', async () => {
    const { workers, store } = setup();
    const done = store.getState().load(5);
    expect(store.getState()).toMatchObject({ status: 'loading', seed: 5, session: null });
    workers[0]?.answer(0);
    await done;
    expect(store.getState().status).toBe('ready');
    expect(store.getState().session?.seed).toBe(5);
  });

  it('ignores an older request that finishes late', async () => {
    const { workers, store } = setup();
    const first = store.getState().load(1);
    const second = store.getState().load(2);
    workers[0]?.answer(1);
    workers[0]?.answer(0);
    await Promise.all([first, second]);
    expect(store.getState().session?.seed).toBe(2);
  });

  it('records errors', async () => {
    const failing: Generate = () => Promise.reject(new Error('nope'));
    const store = createSessionStore(failing);
    await store.getState().load(1);
    expect(store.getState()).toMatchObject({ status: 'error', error: 'nope' });
  });
});
