/**
 * Level 3: the large orders inside the flow (HANDOFF §5.1 step 4).
 *
 * Orders are labeled shares of the volume already traded at a price and second.
 * Where that volume is too small to hold them it is topped up; a price that
 * didn't trade is never used, so candles don't change.
 *
 * A cross is a print that is both sides at once: half its shares are added to
 * the bid and half to the ask, so delta doesn't move. It says nothing about what
 * price does next, and must never be read as a signal.
 */
import type { Tick } from '../price';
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
  /** The aggressor. A cross is recorded once for each side. */
  side: L3Side;
  size: number;
  kind: L3Kind;
  /** One cluster, iceberg or cross: one bubble. Unique within a session. */
  groupId: number;
  /** The scripted event it was part of. */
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
    /** Set for an iceberg defense: the price held, and the signature's seconds. */
    iceberg?: { price: Tick; side: L3Side; startSec: number; revealSec: number };
    /** An exhaustion's thin price, which must stay thin. */
    avoid?: Tick;
  })[];
  reactions: readonly Span[];
}

/** Clusters added during each scripted event and zone reaction. */
const CLUSTERS_PER_SPAN = [1, 3] as const;
/** A cluster's orders land within this many seconds. */
const CLUSTER_SECONDS = 4;
/** Of an iceberg's refills, how many come with a smaller order from the other side. */
const ICEBERG_OTHER_SIDE = 0.15;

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
): Omit<L3Order, 'id'>[] {
  const index = tape.secIndex.get(day) as Uint32Array;
  const orders: Draft[] = [];
  /** Shares already given to orders, per tape row and side. */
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
  /** Labels shares of a row as an order, topping the row up if it is short. */
  const carve = (sec: number, row: number, order: Omit<Draft, 'day' | 'ms' | 'price'>) => {
    const volume = order.side === 'buy' ? tape.askVol : tape.bidVol;
    const used = (claimed[order.side].get(row) ?? 0) + order.size;
    claimed[order.side].set(row, used);
    if (used > (volume[row] as number)) volume[row] = used;
    record(sec, row, order);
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

  for (const event of spans.events) {
    if (event.iceberg) {
      const { price, side, startSec, revealSec } = event.iceberg;
      const seconds: [number, number][] = [];
      for (let s = startSec; s <= revealSec; s++) {
        const row = rowOf(s, price);
        if (row >= 0) seconds.push([s, row]);
      }
      const groupId = nextGroup();
      const refills = rng.int(...config.iceberg.ordersRange);
      const other = side === 'buy' ? 'sell' : 'buy';
      for (let i = 0; i < refills && seconds.length > 0; i++) {
        // Spread evenly over the visits to the price.
        const [sec, row] = seconds[Math.floor((i * seconds.length) / refills)] as [number, number];
        const order = { kind: 'iceberg' as const, groupId, eventId: event.id };
        carve(sec, row, { ...order, side, size: config.iceberg.clipSize });
        if (rng.chance(ICEBERG_OTHER_SIDE)) {
          const size = rng.pick(config.institutional.clipSizes);
          carve(sec, row, { ...order, side: other, size });
        }
      }
    }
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
  return orders.sort((a, b) => a.ms - b.ms);
}
