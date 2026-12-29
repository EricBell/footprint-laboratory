import { describe, expect, it } from 'vitest';
import { generateSession, getSymbolConfig, handleRequest, tapeHash } from '../../src/engine';

const request = {
  type: 'generate',
  id: 7,
  seed: 42,
  symbol: 'SPY',
  playDate: '2026-12-29',
} as const;
const clock = () => {
  let t = 0;
  return () => (t += 5);
};

describe('handleRequest', () => {
  it('returns the session and its timing', () => {
    const { response } = handleRequest(request, clock());
    expect(response).toMatchObject({ type: 'done', id: 7, generationMs: 5 });
  });

  it('survives a transfer: the receiver gets the data, the sender gives it up', () => {
    const { response, transfer } = handleRequest(request, clock());
    const received = structuredClone(response, { transfer });
    if (response.type !== 'done' || received.type !== 'done') throw new Error('expected done');

    const direct = generateSession(42, getSymbolConfig('SPY'), '2026-12-29');
    expect(tapeHash(received.session.tape)).toBe(tapeHash(direct.tape));
    expect(received.session.tape.secIndex.size).toBe(6);
    // Detached, so nothing was copied.
    expect(response.session.tape.price.byteLength).toBe(0);
    expect(response.session.tape.last.get(0)?.byteLength).toBe(0);
  });

  it('reports failures as a message', () => {
    const { response, transfer } = handleRequest({ ...request, symbol: 'TSLA' }, clock());
    expect(response).toMatchObject({ type: 'error', id: 7 });
    expect(response.type === 'error' && response.message).toMatch(/Unknown symbol "TSLA"/);
    expect(transfer).toEqual([]);
  });
});
