/** Finished sessions, newest first, each with a replay. */
import { formatMoney } from '../../chart';
import { secToClock } from '../../engine';
import { useDrillStore, useHistoryStore } from '../../state';
import { tone } from './TradeSummary';

export function HistoryList() {
  const { records, loading, error, open } = useHistoryStore();
  const drilling = useDrillStore((s) => s.current !== null || s.loading);
  return (
    <details className="history-list">
      <summary>History ({records.length})</summary>
      {error && <p className="error">{error}</p>}
      {records.length === 0 && <p>Stopped and finished sessions appear here.</p>}
      <ul>
        {records.map((r) => {
          const pnl = r.trades.reduce((sum, t) => sum + t.pnl, 0);
          const right = r.answers.filter((a) => a.chosen === a.answer).length;
          return (
            <li key={r.id}>
              <div>
                <b>#{r.seed}</b> {r.date} to {secToClock(r.endSec)}
              </div>
              <div>
                <span className={tone(pnl)}>{formatMoney(pnl, true)}</span> · {r.trades.length}{' '}
                trades
                {r.answers.length > 0 && ` · drills ${right}/${r.answers.length}`}
              </div>
              <div className="lab-row">
                <button
                  type="button"
                  disabled={loading || drilling}
                  onClick={() => void open(r.id)}
                >
                  Replay
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
