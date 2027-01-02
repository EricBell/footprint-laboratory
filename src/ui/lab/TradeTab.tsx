/** The option chain and the order ticket. A click on an ask buys, on a bid sells. */
import { useState } from 'react';
import { formatMoney } from '../../chart';
import { formatPrice, getSymbolConfig } from '../../engine';
import { useSessionStore, useTradingStore } from '../../state';
import {
  CONTRACT_SIZE,
  describeLegs,
  isCredit,
  netQuote,
  optionChain,
  type Leg,
  type OptionQuote,
} from '../../trading';
import { ExitField } from './ExitField';
import { NO_EXIT, dollars, signedPremium, toExit } from './levels';

export function TradeTab() {
  const symbol = useSessionStore((s) => s.symbol);
  const { underlying, sec, live, contracts, commission, buyingPower, open } = useTradingStore();
  const lock = useTradingStore((s) => s.lock);
  const config = getSymbolConfig(symbol);
  const [vertical, setVertical] = useState(false);
  const [legs, setLegs] = useState<Leg[]>([]);
  const [count, setCount] = useState(String(contracts));
  const [type, setType] = useState<'market' | 'limit'>('market');
  const [limit, setLimit] = useState('');
  const [stop, setStop] = useState(NO_EXIT);
  const [target, setTarget] = useState(NO_EXIT);
  if (underlying === 0) return <p>No session loaded.</p>;

  /** Puts a contract in the ticket; a vertical keeps the other side if it fits. */
  const pick = (quote: OptionQuote, side: 1 | -1) => {
    const leg: Leg = { type: quote.type, strike: quote.strike, side };
    if (!vertical) return setLegs([leg]);
    const other = legs.find(
      (l) => l.side !== side && l.type === leg.type && l.strike !== leg.strike,
    );
    setLegs(other ? (side === 1 ? [leg, other] : [other, leg]) : [leg]);
  };
  const picked = (quote: OptionQuote, side: 1 | -1) =>
    legs.some((l) => l.type === quote.type && l.strike === quote.strike && l.side === side);
  const price = (quote: OptionQuote, side: 1 | -1) => (
    <button
      type="button"
      aria-pressed={picked(quote, side)}
      aria-label={`${side === 1 ? 'Buy' : 'Sell'} ${formatPrice(quote.strike, config.tickSize)} ${quote.type}`}
      disabled={side === -1 && !vertical}
      onClick={() => pick(quote, side)}
    >
      {((side === 1 ? quote.ask : quote.bid) / 100).toFixed(2)}
    </button>
  );

  const complete = vertical ? legs.length === 2 : legs.length === 1 && legs[0]?.side === 1;
  const net = complete ? netQuote(config, legs, underlying, sec).ask : 0;
  const credit = complete && isCredit(legs);
  const number = Number(count);
  const amount = dollars(limit);
  const signed = type === 'limit' && amount !== undefined ? signedPremium(legs, amount) : undefined;
  const ready =
    complete &&
    Number.isInteger(number) &&
    number > 0 &&
    (type === 'market' || amount !== undefined);
  const perShare = signed ?? net;
  const width = legs.length === 2 ? Math.abs((legs[0]?.strike ?? 0) - (legs[1]?.strike ?? 0)) : 0;
  const needed = ready
    ? (perShare >= 0 ? perShare : width * config.tickSize * 100 + perShare) *
        CONTRACT_SIZE *
        number +
      commission * legs.length * number
    : 0;

  const send = () => {
    const sent = open(legs, number, {
      limit: signed,
      stop: toExit(config, legs, stop),
      target: toExit(config, legs, target),
    });
    if (!sent) return;
    setLegs([]);
    setStop(NO_EXIT);
    setTarget(NO_EXIT);
    setLimit('');
  };

  return (
    <>
      <div className="trade-line">
        <span>
          {symbol} {formatPrice(underlying, config.tickSize)} · 0DTE
        </span>
        <label>
          <input
            type="checkbox"
            checked={vertical}
            onChange={(e) => {
              setVertical(e.target.checked);
              setLegs([]);
            }}
          />
          Vertical
        </label>
      </div>
      <table className="chain">
        <thead>
          <tr>
            <th>Δ</th>
            <th>Bid</th>
            <th>Call ask</th>
            <th>Strike</th>
            <th>Bid</th>
            <th>Put ask</th>
            <th>Δ</th>
          </tr>
        </thead>
        <tbody>
          {optionChain(config, underlying, sec).map(({ strike, call, put }) => (
            <tr key={strike} className={strike <= underlying ? 'below' : ''}>
              <td>{call.delta.toFixed(2)}</td>
              <td>{price(call, -1)}</td>
              <td>{price(call, 1)}</td>
              <th>{formatPrice(strike, config.tickSize)}</th>
              <td>{price(put, -1)}</td>
              <td>{price(put, 1)}</td>
              <td>{put.delta.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ticket">
        <p>
          {complete ? (
            <b>
              {describeLegs(config, legs)} · {credit ? 'credit' : 'debit'}{' '}
              {(Math.abs(net) / 100).toFixed(2)}
            </b>
          ) : vertical ? (
            'Click an ask to buy one strike and a bid to sell another.'
          ) : (
            'Click an ask to buy that option.'
          )}
        </p>
        <div className="fields">
          <label>
            Contracts
            <input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
          </label>
          <label>
            Order
            <select value={type} onChange={(e) => setType(e.target.value as 'market' | 'limit')}>
              <option value="market">Market</option>
              <option value="limit">Limit</option>
            </select>
          </label>
          {type === 'limit' && (
            <label>
              {credit ? 'Least credit' : 'Most to pay'}
              <input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} />
            </label>
          )}
          <ExitField label="Stop" symbol={symbol} value={stop} onChange={setStop} />
          <ExitField label="Target" symbol={symbol} value={target} onChange={setTarget} />
        </div>
        <button
          type="button"
          className="send"
          disabled={!live || !ready || lock !== null}
          onClick={send}
        >
          {ready
            ? `${credit ? 'Sell' : 'Buy'} ${number} × ${describeLegs(config, legs)}`
            : 'Send order'}
        </button>
        {ready && (
          <small>
            Needs {formatMoney(needed)} of {formatMoney(buyingPower)}
          </small>
        )}
      </div>
    </>
  );
}
