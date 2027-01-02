/** In the sidebar: the Trade button, and positions even with the window closed. */
import { formatMoney } from '../../chart';
import { getSymbolConfig } from '../../engine';
import { useSessionStore, useTradingStore } from '../../state';
import { describeLegs } from '../../trading';

export const tone = (cents: number) => (cents < 0 ? 'down' : cents > 0 ? 'up' : '');

export function TradeSummary() {
  const symbol = useSessionStore((s) => s.symbol);
  const { equity, openPnl, positions, working, windowOpen, setWindow } = useTradingStore();
  const { live, lock, flatten, flattenAll } = useTradingStore();
  const enabled = live && lock !== 'all';
  const config = getSymbolConfig(symbol);
  return (
    <div className="trade-summary">
      <button
        type="button"
        aria-pressed={windowOpen}
        onClick={() => setWindow({ open: !windowOpen })}
      >
        Trade
      </button>
      <div>
        <span>Equity</span>
        <b>{formatMoney(equity)}</b>
      </div>
      <div>
        <span>Open P&amp;L</span>
        <b className={tone(openPnl)}>{formatMoney(openPnl, true)}</b>
      </div>
      {positions.map((p) => (
        <div key={p.id}>
          <span>
            {p.contracts} × {describeLegs(config, p.legs)}
          </span>
          <b className={tone(p.pnl)}>{formatMoney(p.pnl, true)}</b>
          <button type="button" disabled={!enabled} onClick={() => flatten(p.id)}>
            Flatten
          </button>
        </div>
      ))}
      {(positions.length > 0 || working.length > 0) && (
        <button type="button" disabled={!enabled} onClick={flattenAll}>
          Flatten all
        </button>
      )}
    </div>
  );
}
