/**
 * Large orders grouped into the markers on the chart (HANDOFF §6.4). Only what
 * has been revealed counts. An iceberg is shown from its third fill, and takes
 * in the institutional orders at its price while it is there (Figure 4).
 */
import type { IcebergOrder, L3Order } from '../engine';
import type { Revealed, Timeframe } from './bars';

export type MarkerLayout = 'atPrice' | 'stacked' | 'onePerBar';
export type BubbleKind = 'instBuy' | 'instSell' | 'iceberg' | 'cross';

/** A detector needs a few refills before it can tell. */
export const ICEBERG_FILLS_TO_SHOW = 3;

export interface Bubble {
  /** Stays the same while the marker grows. */
  key: string;
  day: number;
  /** Start second of its candle. */
  barStart: number;
  kind: BubbleKind;
  /** Where it sits, in ticks. */
  price: number;
  count: number;
  shares: number;
  /** Oldest first. */
  orders: L3Order[];
}

const kindOf = (o: L3Order): BubbleKind =>
  o.kind === 'institutional' ? (o.side === 'buy' ? 'instBuy' : 'instSell') : o.kind;

/** `orders` and `icebergs` are a session's, oldest first. Returns the markers, oldest candle first. */
export function groupBubbles(
  orders: readonly L3Order[],
  icebergs: readonly IcebergOrder[],
  upTo: Revealed,
  timeframe: Timeframe,
  layout: MarkerLayout,
): Bubble[] {
  const shown = orders.filter(
    (o) => o.day < upTo.day || (o.day === upTo.day && Math.floor(o.ms / 1000) <= upTo.sec),
  );
  const fills = new Map<number, number>();
  for (const o of shown) {
    if (o.kind === 'iceberg') fills.set(o.groupId, (fills.get(o.groupId) ?? 0) + 1);
  }
  const spotted = icebergs.filter((i) => (fills.get(i.id) ?? 0) >= ICEBERG_FILLS_TO_SHOW);

  const bubbles = new Map<string, Bubble>();
  for (const order of shown) {
    const sec = Math.floor(order.ms / 1000);
    const barStart = sec - (sec % (timeframe * 60));
    let kind = kindOf(order);
    let group = order.groupId;
    if (order.kind === 'iceberg') {
      if ((fills.get(group) as number) < ICEBERG_FILLS_TO_SHOW) continue;
    } else if (order.kind === 'institutional') {
      const within = spotted.find(
        (i) =>
          i.day === order.day && i.price === order.price && sec >= i.startSec && sec <= i.endSec,
      );
      if (within) {
        kind = 'iceberg';
        group = within.id;
      }
    }
    const key = `${order.day}:${barStart}:${kind}${layout === 'onePerBar' ? '' : `:${group}`}`;
    let bubble = bubbles.get(key);
    if (!bubble) {
      bubble = {
        key,
        day: order.day,
        barStart,
        kind,
        price: order.price,
        count: 0,
        shares: 0,
        orders: [],
      };
      bubbles.set(key, bubble);
    }
    bubble.orders.push(order);
    bubble.count += 1;
    bubble.shares += order.size;
  }
  for (const bubble of bubbles.values()) {
    // The average price by shares, which is the price itself when all agree.
    const value = bubble.orders.reduce((sum, o) => sum + o.price * o.size, 0);
    bubble.price = Math.round(value / bubble.shares);
  }
  return [...bubbles.values()].sort((a, b) => a.day - b.day || a.barStart - b.barStart);
}
