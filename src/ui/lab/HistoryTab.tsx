/** Every closed trade, newest first. */
import { formatMoney } from '../../chart';
import { getSymbolConfig, secToClock } from '../../engine';
import { useSessionStore, useTradingStore } from '../../state';
import { describeLegs, type CloseReason } from '../../trading';
import { tone } from './TradeSummary';

const REASONS: Record<CloseReason, string> = {
  order: 'Closed',
  stop: 'Stop',
  target: 'Target',
  expiry: 'Expiry',
  session_end: 'Session end',
};

const duration = (seconds: number) =>
  `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;

export function HistoryTab() {
  const symbol = useSessionStore((s) => s.symbol);
  const trades = useTradingStore((s) => s.trades);
  const config = getSymbolConfig(symbol);
  if (trades.length === 0) return <p>No trades yet.</p>;
  return (
    <table className="history">
      <thead>
        <tr>
          <th>Session</th>
          <th>Trade</th>
          <th>Entry</th>
          <th>Exit</th>
          <th>P&amp;L</th>
          <th>Held</th>
        </tr>
      </thead>
      <tbody>
        {[...trades].reverse().map((t, i) => (
          <tr key={trades.length - i}>
            <td>#{t.session}</td>
            <td>
              {t.contracts} × {describeLegs(config, t.legs)}
            </td>
            <td>
              {(Math.abs(t.entry) / 100).toFixed(2)}
              <small>{secToClock(t.openedSec)}</small>
            </td>
            <td>
              {(Math.abs(t.exit) / 100).toFixed(2)}
              <small>
                {secToClock(t.closedSec)} {REASONS[t.reason]}
              </small>
            </td>
            <td className={tone(t.pnl)}>{formatMoney(t.pnl, true)}</td>
            <td>{duration(t.closedSec - t.openedSec)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
