/** Open positions with their stop, target and closing, then working orders. */
import { useState } from 'react';
import { formatMoney } from '../../chart';
import { getSymbolConfig, secToClock, type SymbolConfig } from '../../engine';
import { useSessionStore, useTradingStore, type PositionView } from '../../state';
import { describeLegs, type Order } from '../../trading';
import { ExitField } from './ExitField';
import { dollars, fromExit, signedPremium, toExit } from './levels';
import { tone } from './TradeSummary';

const premium = (cents: number) => (Math.abs(cents) / 100).toFixed(2);

function PositionCard({ position, config }: { position: PositionView; config: SymbolConfig }) {
  const { live, close, setExits, flatten } = useTradingStore();
  const [count, setCount] = useState('');
  const [limit, setLimit] = useState('');
  // The boxes show what is set until they are edited.
  const set = { stop: fromExit(config, position.stop), target: fromExit(config, position.target) };
  const from = JSON.stringify(set);
  const [draft, setDraft] = useState<{ from: string; value: typeof set } | null>(null);
  const shown = draft?.from === from ? draft.value : set;
  const change = (value: typeof set) => setDraft({ from, value });
  const pending = JSON.stringify(shown) !== from;
  const number = count.trim() === '' ? position.contracts : Number(count);
  const amount = dollars(limit);

  return (
    <li>
      <div className="trade-line">
        <b>
          {position.contracts} × {describeLegs(config, position.legs)}
        </b>
        <span>
          {premium(position.entry)} → {premium(position.value)}
        </span>
        <b className={tone(position.pnl)}>{formatMoney(position.pnl, true)}</b>
        <button type="button" disabled={!live} onClick={() => flatten(position.id)}>
          Flatten
        </button>
      </div>
      <div className="fields">
        <ExitField
          label="Stop"
          symbol={config.symbol}
          value={shown.stop}
          onChange={(stop) => change({ ...shown, stop })}
        />
        <ExitField
          label="Target"
          symbol={config.symbol}
          value={shown.target}
          onChange={(target) => change({ ...shown, target })}
        />
        <button
          type="button"
          disabled={!live}
          onClick={() => {
            const accepted = setExits(position.id, {
              stop: toExit(config, position.legs, shown.stop),
              target: toExit(config, position.legs, shown.target),
            });
            // A refused level stays in the box to be corrected.
            if (accepted) setDraft(null);
          }}
        >
          Set
        </button>
      </div>
      {pending && <p className="pending">Not set yet: press Set.</p>}
      <div className="fields">
        <label>
          Contracts
          <input
            inputMode="numeric"
            placeholder="all"
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </label>
        <label>
          Limit
          <input
            inputMode="decimal"
            placeholder="market"
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={!live}
          onClick={() =>
            close(position.id, {
              contracts: number,
              // Closing a credit spread pays: the same sign as its entry.
              limit: amount === undefined ? undefined : signedPremium(position.legs, amount),
            })
          }
        >
          Close
        </button>
      </div>
    </li>
  );
}

const describeOrder = (config: SymbolConfig, o: Order) =>
  `${o.action === 'open' ? 'Open' : 'Close'} ${o.contracts} × ${describeLegs(config, o.legs)} · ` +
  `${o.limit === undefined ? 'market' : `limit ${premium(o.limit)}`} · ${secToClock(o.placedSec)}`;

export function PositionsTab() {
  const symbol = useSessionStore((s) => s.symbol);
  const { positions, working, cancel, live, flattenAll } = useTradingStore();
  const config = getSymbolConfig(symbol);
  return (
    <>
      {positions.length === 0 && <p>No open positions.</p>}
      {(positions.length > 0 || working.length > 0) && (
        <button type="button" disabled={!live} onClick={flattenAll}>
          Flatten all
        </button>
      )}
      <ul className="cards">
        {positions.map((p) => (
          <PositionCard key={p.id} position={p} config={config} />
        ))}
      </ul>
      {working.length > 0 && <h3>Working orders</h3>}
      <ul className="cards">
        {working.map((order) => (
          <li key={order.id} className="trade-line">
            <span>{describeOrder(config, order)}</span>
            <button type="button" onClick={() => cancel(order.id)}>
              Cancel
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
