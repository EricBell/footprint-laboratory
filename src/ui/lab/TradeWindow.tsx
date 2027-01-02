/** The floating trade window: chain and ticket, positions, history, account. */
import { useRef, useState, type PointerEvent } from 'react';
import { formatMoney } from '../../chart';
import { useTradingStore } from '../../state';
import { AccountTab } from './AccountTab';
import { HistoryTab } from './HistoryTab';
import { PositionsTab } from './PositionsTab';
import { TradeTab } from './TradeTab';
import { tone } from './TradeSummary';

const TABS = ['Trade', 'Positions', 'History', 'Account'] as const;

export function TradeWindow() {
  const { windowOpen, windowAt, setWindow, error, live, lock } = useTradingStore();
  const { equity, cash, buyingPower, openPnl, closedPnl, positions, working } = useTradingStore();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Trade');
  /** Where the window is while dragged, and the grab point inside it. */
  const [dragged, setDragged] = useState<{ x: number; y: number } | null>(null);
  const grab = useRef({ x: 0, y: 0 });
  // Practice is another market: the window comes back with the session.
  if (!windowOpen || lock === 'all') return null;
  const at = dragged ?? windowAt;

  /** Keeps the title bar on screen. */
  const within = (e: PointerEvent) => ({
    x: Math.min(window.innerWidth - 80, Math.max(0, e.clientX - grab.current.x)),
    y: Math.min(window.innerHeight - 40, Math.max(0, e.clientY - grab.current.y)),
  });
  const count = positions.length + working.length;

  return (
    <section
      className="trade-window"
      role="dialog"
      aria-label="Trade"
      style={{ left: at.x, top: at.y }}
    >
      <header
        onPointerDown={(e) => {
          if (e.target instanceof HTMLButtonElement) return;
          grab.current = { x: e.clientX - at.x, y: e.clientY - at.y };
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragged(at);
        }}
        onPointerMove={(e) => dragged && setDragged(within(e))}
        onPointerUp={(e) => {
          if (!dragged) return;
          setWindow({ at: within(e) });
          setDragged(null);
        }}
      >
        <h2>Trade{live ? '' : ' (start a session to send orders)'}</h2>
        <button type="button" aria-label="Close" onClick={() => setWindow({ open: false })}>
          ✕
        </button>
      </header>
      <dl className="trade-money">
        {(
          [
            ['Equity', formatMoney(equity), ''],
            ['Cash', formatMoney(cash), ''],
            ['Buying power', formatMoney(buyingPower), ''],
            ['Open P&L', formatMoney(openPnl, true), tone(openPnl)],
            ['Closed P&L', formatMoney(closedPnl, true), tone(closedPnl)],
          ] as const
        ).map(([name, value, color]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd className={color}>{value}</dd>
          </div>
        ))}
      </dl>
      <nav>
        {TABS.map((name) => (
          <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>
            {name}
            {name === 'Positions' && count > 0 ? ` (${count})` : ''}
          </button>
        ))}
      </nav>
      {error && <p className="error">{error}</p>}
      <div className="trade-body">
        {tab === 'Trade' && <TradeTab />}
        {tab === 'Positions' && <PositionsTab />}
        {tab === 'History' && <HistoryTab />}
        {tab === 'Account' && <AccountTab />}
      </div>
    </section>
  );
}
