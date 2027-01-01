/** What the chart shows of the run's trading: entries, exits and price levels. */
import { getSymbolConfig, type Tick } from '../engine';
import { bias, describeLegs, type Position, type Trade } from '../trading';
import { formatMoney } from './format';

export interface TradeMark {
  sec: number;
  /** Underlying ticks. */
  price: Tick;
  kind: 'entry' | 'exit';
  /** For an entry: which way the position wants the price to go. */
  up: boolean;
  text: string;
  gain: boolean;
}

export interface TradeLine {
  price: Tick;
  kind: 'stop' | 'target' | 'strike';
  text: string;
}

export interface TradeOverlay {
  marks: TradeMark[];
  lines: TradeLine[];
}

export function tradeOverlay(
  symbol: string,
  positions: readonly Position[],
  trades: readonly Trade[],
): TradeOverlay {
  const config = getSymbolConfig(symbol);
  const marks: TradeMark[] = [];
  const lines: TradeLine[] = [];
  const entry = (p: Position | Trade) => {
    const name = describeLegs(config, p.legs);
    const up = bias(p.legs) === 1;
    marks.push({
      sec: p.openedSec,
      price: p.entryUnderlying,
      kind: 'entry',
      up,
      text: name,
      gain: up,
    });
  };
  for (const trade of trades) {
    entry(trade);
    marks.push({
      sec: trade.closedSec,
      price: trade.exitUnderlying,
      kind: 'exit',
      up: bias(trade.legs) === 1,
      text: formatMoney(trade.pnl, true),
      gain: trade.pnl >= 0,
    });
  }
  for (const p of positions) {
    entry(p);
    const name = describeLegs(config, p.legs);
    for (const leg of p.legs) {
      lines.push({
        price: leg.strike,
        kind: 'strike',
        text: `${leg.side === 1 ? '+' : '−'}${name}`,
      });
    }
    for (const kind of ['stop', 'target'] as const) {
      const exit = p[kind];
      if (exit?.on === 'underlying') {
        lines.push({ price: exit.price, kind, text: `${kind.toUpperCase()} ${name}` });
      }
    }
  }
  return { marks, lines };
}
