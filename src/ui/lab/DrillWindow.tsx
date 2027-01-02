/** The drill's question, then its answer. It floats, so the chart stays usable. */
import { useRef, useState } from 'react';
import { formatPrice, getSymbolConfig, secToClock } from '../../engine';
import { useDrillStore } from '../../state';
import { ANSWERS, ANSWER_NAMES, explain } from '../../training';

export function DrillWindow() {
  const { current, loading, answer, close, practice } = useDrillStore();
  const [at, setAt] = useState({ x: 24, y: 130 });
  const grab = useRef<{ x: number; y: number } | null>(null);
  if (!current) return null;
  const { drill, session, mode, chosen } = current;
  const { tickSize } = getSymbolConfig(session.symbol);
  const isPractice = mode === 'practice';

  return (
    <section
      className="trade-window drill-window"
      role="dialog"
      aria-label="Drill"
      style={{ left: at.x, top: at.y }}
    >
      <header
        onPointerDown={(e) => {
          grab.current = { x: e.clientX - at.x, y: e.clientY - at.y };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!grab.current) return;
          setAt({
            x: Math.min(window.innerWidth - 80, Math.max(0, e.clientX - grab.current.x)),
            y: Math.min(window.innerHeight - 40, Math.max(0, e.clientY - grab.current.y)),
          });
        }}
        onPointerUp={() => (grab.current = null)}
      >
        <h2>
          {isPractice ? 'Practice drill' : 'Drill'} · {secToClock(drill.sec)}
        </h2>
      </header>
      <p>What is happening near {formatPrice(drill.price, tickSize)}?</p>
      {chosen === null ? (
        <div className="drill-choices">
          {ANSWERS.map((name) => (
            <button key={name} type="button" disabled={loading} onClick={() => answer(name)}>
              {ANSWER_NAMES[name]}
            </button>
          ))}
        </div>
      ) : (
        <>
          <p>
            <b className={chosen === drill.answer ? 'up' : 'down'}>
              {chosen === drill.answer ? 'Right' : `Wrong, you chose ${ANSWER_NAMES[chosen]}`}
            </b>
            {' · '}
            <b>{ANSWER_NAMES[drill.answer]}</b>
          </p>
          <p>{explain(drill, tickSize)}</p>
        </>
      )}
      <div className="drill-choices">
        {isPractice ? (
          <>
            {chosen !== null && (
              <button type="button" disabled={loading} onClick={() => void practice()}>
                {loading ? 'Loading…' : 'Next drill'}
              </button>
            )}
            <button type="button" onClick={close}>
              Done
            </button>
          </>
        ) : (
          chosen !== null && (
            <button type="button" onClick={close}>
              Resume
            </button>
          )
        )}
      </div>
    </section>
  );
}
