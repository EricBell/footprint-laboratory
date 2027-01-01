/**
 * Level 3: the large orders inside the flow (HANDOFF §5.1 step 4).
 *
 * Orders are labeled shares of the volume already traded at a price and second.
 * Where that volume is too small to hold them it is topped up; a price that
 * didn't trade is never used, so candles don't change.
 *
 * An iceberg is a resting limit order (a simplified Nasdaq reserve order): it
 * shows a small slice and holds back the rest. Aggressors trading at its price
 * fill the slice; the next one joins the back of the queue, so other shares
 * trade first. The tape has no order book, so that queue is estimated. Its
 * fills are recorded with the resting order's side: a buy's shares are in the
 * bid column, where sellers hit it.
 *
 * A cross is a print that is both sides at once: half its shares are added to
 * the bid and half to the ask, so delta doesn't move. It says nothing about what
 * price does next, and must never be read as a signal.
 */
import type { Tick } from '../price';
import type { IcebergEnding, ScriptIceberg } from './events';
import type { Rng } from '../rng';
import type { SymbolConfig } from '../symbols/schema';
import type { Tape } from '../tape';
import { RTH_SECONDS } from '../time';

export type L3Side = 'buy' | 'sell';
export type L3Kind = 'institutional' | 'iceberg' | 'cross';

export interface L3Order {
  id: number;
  day: number;
  /** Milliseconds since 09:30. */
  ms: number;
  price: Tick;
  /**
   * For an iceberg fill, the resting order's side. Otherwise the aggressor; a
   * cross is recorded once for each side.
   */
  side: L3Side;
  size: number;
  kind: L3Kind;
  /** One cluster, iceberg (its order's id) or cross: one bubble. Unique within a session. */
  groupId: number;
  /** The scripted event it was part of. */
  eventId?: number;
}

export interface IcebergOrder {
  /** Also the `groupId` of its fills in `l3`. */
  id: number;
  day: number;
  side: L3Side;
  /** The limit price. */
  price: Tick;
  total: number;
  /** The size a fresh slice shows, before each one is varied a little. */
  visibleSize: number;
  /** First second it can fill, and the last before it is gone or expires. */
  startSec: number;
  endSec: number;
  /** `resting`: the price held and the order was still there when it expired. */
  ending: IcebergEnding;
  /** These four add up to `total`. */
  executed: number;
  visible: number;
  hidden: number;
  cancelled: number;
  /** The scripted event it was part of; none at a zone. */
  eventId?: number;
}

/** A stretch of the day that draws large orders. */
export interface Span {
  startSec: number;
  endSec: number;
}

export interface DaySpans {
  events: readonly (Span & {
    id: number;
    /** An exhaustion's thin price, which must stay thin. */
    avoid?: Tick;
  })[];
  reactions: readonly Span[];
  /** Seconds of the day, oldest first. */
  icebergs: readonly (ScriptIceberg & { eventId?: number })[];
}

/** Clusters added during each scripted event and zone reaction. */
const CLUSTERS_PER_SPAN = [1, 3] as const;
/** A cluster's orders land within this many seconds. */
const CLUSTER_SECONDS = 4;
/** Each fresh slice is this much of the usual visible size. */
const SLICE = [0.8, 1.2] as const;
/** Shares of a cancelled or still resting order that had filled, of its total. */
const CANCELLED_FILLED = [0.2, 0.8] as const;
const RESTING_FILLED = [0.3, 0.9] as const;

type Draft = Omit<L3Order, 'id'>;

/**
 * Picks one day's large orders, topping up `tape` where they need it.
 * `nextGroup` numbers the groups; the orders come back oldest first, without ids.
 */
export function addLargeOrders(
  tape: Tape,
  config: SymbolConfig,
  day: number,
  spans: DaySpans,
  rng: Rng,
  nextGroup: () => number,
): { orders: Omit<L3Order, 'id'>[]; icebergs: IcebergOrder[] } {
  const index = tape.secIndex.get(day) as Uint32Array;
  const orders: Draft[] = [];
  const icebergs: IcebergOrder[] = [];
  /** Shares already given to orders, per tape row and aggressor column. */
  const claimed = { buy: new Map<number, number>(), sell: new Map<number, number>() };

  /** The tape row of `price` in second `sec`, or -1. */
  const rowOf = (sec: number, price: Tick) => {
    for (let i = index[sec] as number; i < (index[sec + 1] as number); i++) {
      if (tape.price[i] === price) return i;
    }
    return -1;
  };
  /** The row with most volume in `sec`, or -1. */
  const heaviest = (sec: number, avoid?: Tick) => {
    let best = -1;
    let most = 0;
    for (let i = index[sec] as number; i < (index[sec + 1] as number); i++) {
      const volume = (tape.bidVol[i] as number) + (tape.askVol[i] as number);
      if (volume > most && tape.price[i] !== avoid) [best, most] = [i, volume];
    }
    return best;
  };
  const heavierSide = (row: number): L3Side =>
    (tape.askVol[row] as number) >= (tape.bidVol[row] as number) ? 'buy' : 'sell';

  const record = (sec: number, row: number, order: Omit<Draft, 'day' | 'ms' | 'price'>) => {
    orders.push({
      ...order,
      day,
      ms: sec * 1000 + rng.int(0, 999),
      price: tape.price[row] as Tick,
    });
  };
  /**
   * Claims shares of a row on one aggressor column, topping it up if short.
   * `ahead` shares of others must fit there too.
   */
  const claim = (row: number, column: L3Side, size: number, ahead = 0) => {
    const volume = column === 'buy' ? tape.askVol : tape.bidVol;
    const used = (claimed[column].get(row) ?? 0) + size;
    claimed[column].set(row, used);
    if (used + ahead > (volume[row] as number)) volume[row] = used + ahead;
  };
  /** Labels shares of a row as an order by an aggressor. */
  const carve = (sec: number, row: number, order: Omit<Draft, 'day' | 'ms' | 'price'>) => {
    claim(row, order.side, order.size);
    record(sec, row, order);
  };

  const iceberg = (plan: DaySpans['icebergs'][number]) => {
    const seconds: [number, number][] = [];
    for (let s = plan.start; s <= plan.last; s++) {
      const row = rowOf(s, plan.price);
      if (row >= 0) seconds.push([s, row]);
    }
    if (seconds.length === 0) return;
    const { totalPctAdv, visiblePctTotal } = config.iceberg;
    const total = Math.round((config.avgDailyVolume * rng.range(...totalPctAdv)) / 100);
    const visibleSize = Math.max(1, Math.round((total * rng.range(...visiblePctTotal)) / 100));
    const [least, most] = plan.ending === 'cancelled' ? CANCELLED_FILLED : RESTING_FILLED;
    const target = plan.ending === 'filled' ? total : Math.round(total * rng.range(least, most));
    const id = nextGroup();
    let hidden = total;
    let visible = 0;
    let executed = 0;
    /** Shows the next slice, which waits behind whoever is queued already. */
    const refill = () => {
      visible = Math.min(hidden, Math.max(1, Math.round(visibleSize * rng.range(...SLICE))));
      hidden -= visible;
      return rng.int(0, visibleSize);
    };
    let ahead = refill();

    // Aggressive volume arrives unevenly over the visits to the price.
    const weights = seconds.map(() => rng.range(0.5, 1.5));
    let left = weights.reduce((a, b) => a + b, 0);
    // A buy is filled by sellers, who are in the bid column.
    const column = plan.side === 'buy' ? 'sell' : 'buy';
    seconds.forEach(([sec, row], i) => {
      const weight = weights[i] as number;
      let arriving =
        i === seconds.length - 1
          ? target - executed
          : Math.round(((target - executed) * weight) / left);
      left -= weight;
      let waited = 0;
      while (arriving > 0) {
        if (visible === 0) ahead = refill();
        const size = Math.min(visible, arriving);
        waited += ahead;
        ahead = 0;
        claim(row, column, size, waited);
        record(sec, row, {
          side: plan.side,
          size,
          kind: 'iceberg',
          groupId: id,
          eventId: plan.eventId,
        });
        visible -= size;
        executed += size;
        arriving -= size;
      }
    });

    // An order that stays shows its next slice.
    if (plan.ending === 'resting' && visible === 0 && hidden > 0) refill();
    let cancelled = 0;
    if (plan.ending === 'cancelled') {
      cancelled = visible + hidden;
      visible = 0;
      hidden = 0;
    }
    icebergs.push({
      id,
      day,
      side: plan.side,
      price: plan.price,
      total,
      visibleSize,
      startSec: plan.start,
      endSec: plan.last,
      ending: plan.ending,
      executed,
      visible,
      hidden,
      cancelled,
      eventId: plan.eventId,
    });
  };

  const cluster = (start: number, eventId?: number, avoid?: Tick) => {
    const first = heaviest(start, avoid);
    if (first < 0) return;
    const price = tape.price[first] as Tick;
    const side = heavierSide(first);
    // The seconds from `start` on that traded that price.
    const seconds: [number, number][] = [];
    for (let s = start; s < Math.min(RTH_SECONDS, start + CLUSTER_SECONDS); s++) {
      const row = rowOf(s, price);
      if (row >= 0) seconds.push([s, row]);
    }
    const groupId = nextGroup();
    const count = rng.int(...config.institutional.ordersPerCluster);
    for (let i = 0; i < count; i++) {
      const [sec, row] = seconds[rng.int(0, seconds.length - 1)] as [number, number];
      const size = rng.pick(config.institutional.clipSizes);
      carve(sec, row, { side, size, kind: 'institutional', groupId, eventId });
    }
  };

  // First, so that other orders are labeled around them.
  spans.icebergs.forEach(iceberg);

  for (const event of spans.events) {
    for (let i = rng.int(...CLUSTERS_PER_SPAN); i > 0; i--) {
      cluster(rng.int(event.startSec, event.endSec), event.id, event.avoid);
    }
  }
  for (const reaction of spans.reactions) {
    for (let i = rng.int(...CLUSTERS_PER_SPAN); i > 0; i--) {
      cluster(rng.int(reaction.startSec, reaction.endSec));
    }
  }

  // The rest of the day: clusters and crosses at random moments.
  const scripted = [...spans.events, ...spans.reactions];
  const quiet = (sec: number) => !scripted.some((s) => sec >= s.startSec && sec <= s.endSec);
  const hours = RTH_SECONDS / 3600;
  for (let i = Math.round(config.largeOrders.clustersPerHour * hours); i > 0; i--) {
    const sec = rng.int(0, RTH_SECONDS - 1);
    if (quiet(sec)) cluster(sec);
  }
  const [smallest, largest] = config.largeOrders.crossSize;
  for (let i = Math.round(config.largeOrders.crossesPerHour * hours); i > 0; i--) {
    const sec = rng.int(0, RTH_SECONDS - 1);
    const row = heaviest(sec);
    if (row < 0) continue;
    const half = Math.round(rng.int(smallest, largest) / 2);
    const groupId = nextGroup();
    const ms = sec * 1000 + rng.int(0, 999);
    for (const side of ['buy', 'sell'] as const) {
      // Always new volume, on top of what any other order claimed.
      const volume = side === 'buy' ? tape.askVol : tape.bidVol;
      volume[row] = (volume[row] as number) + half;
      claimed[side].set(row, (claimed[side].get(row) ?? 0) + half);
      orders.push({
        day,
        ms,
        price: tape.price[row] as Tick,
        side,
        size: half,
        kind: 'cross',
        groupId,
      });
    }
  }

  // A stable sort: orders in the same millisecond keep the order they were picked in.
  return { orders: orders.sort((a, b) => a.ms - b.ms), icebergs };
}
