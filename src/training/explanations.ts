/**
 * Why a drill's answer is the answer, filled in from its numbers. It tells only
 * what was on the chart at the pause, never how it turned out: in a live session
 * that is still to come. A cross print is never a reason.
 */
import { formatPrice } from '../engine';
import type { Drill } from './drills';

const shares = (n: number) => {
  const size = Math.abs(n);
  return size >= 1000 ? `${(size / 1000).toFixed(1)}K` : String(size);
};
const signed = (n: number) => `${n < 0 ? '−' : '+'}${shares(n)}`;

export function explain(drill: Drill, tickSize: number): string {
  const { facts, answer } = drill;
  const price = formatPrice(drill.price, tickSize);
  const seconds = facts.seconds ?? drill.sec - drill.fromSec + 1;
  const delta = facts.delta ?? 0;
  const totals = `${shares(facts.volume ?? 0)} shares in ${seconds} s, delta ${signed(delta)}`;
  switch (answer) {
    case 'absorption': {
      const [who, amount] =
        delta < 0 ? ['Sellers', facts.bidVolume ?? 0] : ['Buyers', facts.askVolume ?? 0];
      return (
        `${who} hit ${price} with ${shares(amount)} shares (${totals}), ` +
        'but price did not move through it. The other side was taking everything offered.'
      );
    }
    case 'exhaustion': {
      const end = drill.direction === 'down' ? 'high' : 'low';
      return (
        `Price pushed to a new ${end} at ${price} on volume that kept shrinking, ` +
        `with only a thin print at the ${end} (${totals}). The push ran out of traders.`
      );
    }
    case 'iceberg_defense': {
      const who = drill.side === 'sell' ? 'sell' : 'buy';
      return (
        `Price tested ${price} ${facts.tests ?? 'several'} times and could not get through ` +
        `(${totals}). A hidden ${who} order was refilling there.`
      );
    }
    case 'breakout':
      return (
        `Price held between ${formatPrice(facts.rangeLow ?? drill.price, tickSize)} and ` +
        `${formatPrice(facts.rangeHigh ?? drill.price, tickSize)}, then left the range fast ` +
        `on heavy one-sided volume (${totals}).`
      );
    case 'nothing':
      return (
        `Ordinary trading around ${price}: ${totals}. No level was being defended or ` +
        'absorbing, no push ran out, and no range broke.'
      );
  }
}
