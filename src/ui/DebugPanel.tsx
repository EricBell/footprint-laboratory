/** Temporary: shows that the worker produced a session. Removed in chunk 11. */
import { useMemo, useState, type FormEvent } from 'react';
import { formatPrice, getSymbolConfig, isValidSeed, MAX_SEED, tapeHash } from '../engine';
import { useSessionStore } from '../state';

export function DebugPanel() {
  const { status, seed, session, generationMs, error, load } = useSessionStore();
  const [input, setInput] = useState(String(seed));
  const [inputError, setInputError] = useState<string | null>(null);
  const hash = useMemo(() => (session ? tapeHash(session.tape) : null), [session]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = /^\d+$/.test(input.trim()) ? Number(input) : NaN;
    if (!isValidSeed(value)) {
      setInputError(`Enter a whole number from 0 to ${MAX_SEED}.`);
      return;
    }
    setInputError(null);
    void load(value);
  }

  const config = session ? getSymbolConfig(session.symbol) : null;
  const lastDay = session?.days.at(-1);

  return (
    <section className="debug">
      <h1>Footprint Lab</h1>
      <p className="muted">Temporary debug panel. The chart arrives in later chunks.</p>
      <form onSubmit={submit}>
        <label htmlFor="seed">Session number</label>
        <input
          id="seed"
          inputMode="numeric"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" disabled={status === 'loading'}>
          Generate
        </button>
      </form>
      {(inputError ?? error) && <p className="error">{inputError ?? error}</p>}
      {session && config && lastDay && (
        <dl>
          <dt>Symbol</dt>
          <dd>{session.symbol}</dd>
          <dt>Seed</dt>
          <dd>{session.seed}</dd>
          <dt>Rows</dt>
          <dd>{session.tape.length.toLocaleString('en-US')}</dd>
          <dt>Generation</dt>
          <dd>{generationMs?.toFixed(0)} ms</dd>
          <dt>Last price</dt>
          <dd>{formatPrice(lastDay.close, config.tickSize)}</dd>
          <dt>Tape hash</dt>
          <dd>{hash}</dd>
        </dl>
      )}
    </section>
  );
}
