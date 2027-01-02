/**
 * Orders and positions for one session day (HANDOFF §10). Subscribe it to the
 * playback controller's `fills` stage: it sees every second in order, so a
 * catch-up fills as it would have live. Nothing here changes the tape.
 *
 * Only long options and vertical spreads. Net prices are signed: what opening
 * costs is positive for a debit and negative for a credit. So a limit to open
 * fills when the net ask is at or below it, and a limit, stop or target to
 * close compares with the net bid, whichever kind the position is.
 */
import { RTH_LAST_SEC, type SymbolConfig, type Tape, type Tick } from '../engine';
import type { Subscriber } from '../playback';
import {
  CONTRACT_SIZE,
  type Account,
  type CloseReason,
  type SavedPosition,
  type Trade,
} from './account';
import {
  bias,
  intrinsic,
  netQuote,
  toCents,
  tradesOptions,
  type Cents,
  type Leg,
  type Quote,
} from './pricing';

/** A level that closes the position at market when reached. */
export interface Exit {
  /** The underlying's price (ticks), or the position's net price (signed cents). */
  on: 'underlying' | 'premium';
  price: number;
}

export interface Exits {
  stop?: Exit;
  target?: Exit;
}

export type OrderStatus = 'working' | 'filled' | 'cancelled' | 'expired' | 'rejected';

export interface Order {
  id: number;
  action: 'open' | 'close';
  legs: Leg[];
  contracts: number;
  /** Signed net cents; none for a market order. */
  limit?: Cents;
  placedSec: number;
  status: OrderStatus;
  /** Set when filled. */
  filledSec?: number;
  price?: Cents;
  /** For a close: the position, and why. */
  positionId?: number;
  reason: CloseReason;
  /** For an open: attached to the position when it fills. */
  exits: ArmedExits;
  /** Why it was rejected. */
  message?: string;
}

interface ArmedExit extends Exit {
  /** Underlying exits only: reached from below (1) or above (-1). */
  from: 1 | -1;
}

interface ArmedExits {
  stop?: ArmedExit;
  target?: ArmedExit;
}

export interface Position {
  id: number;
  legs: Leg[];
  contracts: number;
  /** Average net cents per share. */
  entry: number;
  openedSec: number;
  entryUnderlying: Tick;
  stop?: ArmedExit;
  target?: ArmedExit;
}

export class OrderError extends Error {}

const sameLegs = (a: readonly Leg[], b: readonly Leg[]) =>
  a.length === b.length &&
  a.every((leg) =>
    b.some((o) => o.type === leg.type && o.strike === leg.strike && o.side === leg.side),
  );

export class Broker implements Subscriber {
  readonly orders: Order[] = [];
  positions: Position[] = [];
  /** This run's trades; they are in the account too. */
  readonly closed: Trade[] = [];
  /** The last second processed; -1 before the start. */
  private sec = -1;
  private nextId = 1;
  private over = false;

  constructor(
    private readonly tape: Tape,
    private readonly config: SymbolConfig,
    readonly account: Account,
    private readonly day = 0,
    private readonly session?: number,
  ) {}

  /** What to save so that a reload can't lose a position. */
  saved(): SavedPosition[] {
    return this.positions.map((p) => ({
      legs: p.legs,
      contracts: p.contracts,
      entry: p.entry,
      openedSec: p.openedSec,
      entryUnderlying: p.entryUnderlying,
      session: this.session,
      value: this.quote(p.legs).bid,
      underlying: this.underlying,
      sec: Math.max(0, this.sec),
    }));
  }

  /** The underlying's last price; before the start, the day before's close. */
  get underlying(): Tick {
    const day = this.sec < 0 ? this.day - 1 : this.day;
    const last = this.tape.last.get(day) as Int32Array;
    return last[this.sec < 0 ? last.length - 1 : this.sec] as Tick;
  }

  quote(legs: readonly Leg[]): Quote {
    return netQuote(this.config, legs, this.underlying, Math.max(0, this.sec));
  }

  /** What the position would fetch now, less what it cost. */
  openPnl(position: Position): Cents {
    return Math.round(
      (this.quote(position.legs).bid - position.entry) * CONTRACT_SIZE * position.contracts,
    );
  }

  /** Cash plus what the open positions would fetch. */
  get equity(): Cents {
    return this.positions.reduce(
      (sum, p) => sum + this.quote(p.legs).bid * CONTRACT_SIZE * p.contracts,
      this.account.cash,
    );
  }

  /** Cash not spoken for by credit spreads or working orders. */
  get buyingPower(): Cents {
    const spreads = this.positions.reduce(
      (sum, p) => sum + (p.entry < 0 ? this.width(p.legs) * CONTRACT_SIZE * p.contracts : 0),
      0,
    );
    const working = this.orders
      .filter((o) => o.status === 'working' && o.action === 'open')
      .reduce(
        (sum, o) => sum + this.cost(o.legs, o.contracts, o.limit ?? this.quote(o.legs).ask),
        0,
      );
    return this.account.cash - spreads - working;
  }

  /** Buys a call or put, or opens a vertical spread. Throws `OrderError`. */
  open(
    legs: readonly Leg[],
    contracts: number,
    { limit, ...exits }: { limit?: Cents } & Exits = {},
  ): Order {
    this.checkTime();
    this.checkLegs(legs);
    this.checkContracts(contracts);
    if (limit !== undefined && !Number.isInteger(limit)) {
      throw new OrderError('A limit is a whole number of cents');
    }
    const needed = this.cost(legs, contracts, limit ?? this.quote(legs).ask);
    if (needed > this.buyingPower) {
      throw new OrderError(
        `Not enough buying power: needs $${(needed / 100).toFixed(2)}, ` +
          `has $${(this.buyingPower / 100).toFixed(2)}`,
      );
    }
    return this.place({
      action: 'open',
      legs: [...legs],
      contracts,
      limit,
      reason: 'order',
      // Checked and fixed now, not when the order fills.
      exits: this.armAll(exits, legs, limit),
    });
  }

  /** Sells to close all or part of a position, at market or at a signed net limit. */
  close(
    positionId: number,
    { contracts, limit }: { contracts?: number; limit?: Cents } = {},
  ): Order {
    this.checkTime();
    const position = this.position(positionId);
    const count = contracts ?? position.contracts;
    this.checkContracts(count);
    if (count > position.contracts) throw new OrderError(`Only ${position.contracts} held`);
    return this.place({
      action: 'close',
      legs: position.legs,
      contracts: count,
      limit,
      positionId,
      reason: 'order',
      exits: {},
    });
  }

  cancel(orderId: number): void {
    const order = this.orders.find((o) => o.id === orderId);
    if (order?.status === 'working') order.status = 'cancelled';
  }

  /**
   * Gets out of a position at market, both legs of a vertical together. Its
   * stop, target and other closing orders are cancelled.
   */
  flatten(positionId: number): void {
    this.checkTime();
    const position = this.position(positionId);
    position.stop = undefined;
    position.target = undefined;
    const closing = this.orders.filter(
      (o) => o.status === 'working' && o.positionId === positionId,
    );
    // Already on its way out: a second click must not put the fill off.
    if (closing.some((o) => o.limit === undefined && o.contracts === position.contracts)) return;
    for (const order of closing) order.status = 'cancelled';
    this.close(positionId);
  }

  /** Flattens every position and cancels every working order. */
  flattenAll(): void {
    this.checkTime();
    for (const order of this.orders) {
      if (order.action === 'open') this.cancel(order.id);
    }
    for (const position of this.positions) this.flatten(position.id);
  }

  /** Replaces a position's stop and target; leave one out to remove it. */
  setExits(positionId: number, exits: Exits): void {
    this.checkTime();
    const position = this.position(positionId);
    const { stop, target } = this.armAll(exits, position.legs);
    position.stop = stop;
    position.target = target;
  }

  onSecond(sec: number): void {
    if (this.over) return;
    this.sec = sec;
    // Nothing trades in the last second: it is the settlement.
    if (sec >= RTH_LAST_SEC) return this.settle();
    for (const order of this.orders) {
      if (order.status === 'working' && order.placedSec < sec) this.tryFill(order);
    }
    this.checkExits();
  }

  onState(state: string): void {
    if (state === 'ended') this.endSession();
  }

  /** Stop, or another session: closes everything at the current quote. */
  endSession(): void {
    if (this.over) return;
    this.finish('cancelled', 'session_end', (p) => this.quote(p.legs).bid);
  }

  /** 16:00: options are worth their intrinsic value. */
  private settle(): void {
    const price = this.underlying;
    this.finish('expired', 'expiry', (p) =>
      p.legs.reduce(
        (sum, leg) => sum + leg.side * intrinsic(this.config, leg.type, leg.strike, price),
        0,
      ),
    );
  }

  private finish(status: OrderStatus, reason: CloseReason, value: (p: Position) => Cents): void {
    for (const order of this.orders) if (order.status === 'working') order.status = status;
    for (const p of [...this.positions]) this.reduce(p, p.contracts, value(p), reason);
    this.over = true;
  }

  private place(order: Omit<Order, 'id' | 'placedSec' | 'status'>): Order {
    const placed: Order = { ...order, id: this.nextId++, placedSec: this.sec, status: 'working' };
    this.orders.push(placed);
    return placed;
  }

  private tryFill(order: Order): void {
    const quote = this.quote(order.legs);
    const opening = order.action === 'open';
    const price = opening ? quote.ask : quote.bid;
    if (order.limit !== undefined && (opening ? price > order.limit : price < order.limit)) return;
    if (!opening) {
      const position = this.positions.find((p) => p.id === order.positionId) as Position;
      this.fill(order, price);
      this.reduce(position, Math.min(order.contracts, position.contracts), price, order.reason);
      return;
    }
    // The price may have moved since the order was checked.
    order.status = 'filled';
    const affordable = this.cost(order.legs, order.contracts, price) <= this.buyingPower;
    if (!affordable) {
      order.status = 'rejected';
      order.message = 'Not enough buying power at the fill price';
      return;
    }
    this.fill(order, price);
    this.account.cash -=
      price * CONTRACT_SIZE * order.contracts + this.fees(order.legs, order.contracts);
    let position = this.positions.find((p) => sameLegs(p.legs, order.legs));
    if (position) {
      const total = position.contracts + order.contracts;
      position.entry = (position.entry * position.contracts + price * order.contracts) / total;
      position.contracts = total;
    } else {
      position = {
        id: this.nextId++,
        legs: order.legs,
        contracts: order.contracts,
        entry: price,
        openedSec: this.sec,
        entryUnderlying: this.underlying,
      };
      this.positions.push(position);
    }
    if (order.exits.stop) position.stop = order.exits.stop;
    if (order.exits.target) position.target = order.exits.target;
  }

  private fill(order: Order, price: Cents): void {
    order.status = 'filled';
    order.filledSec = this.sec;
    order.price = price;
  }

  private reduce(position: Position, contracts: number, exit: Cents, reason: CloseReason): void {
    const fees = this.fees(position.legs, contracts);
    // Nothing is charged to settle at expiry.
    const closing = reason === 'expiry' ? 0 : fees;
    this.account.cash += exit * CONTRACT_SIZE * contracts - closing;
    const trade: Trade = {
      session: this.session,
      legs: position.legs,
      contracts,
      entry: position.entry,
      exit,
      pnl: Math.round((exit - position.entry) * CONTRACT_SIZE * contracts) - fees - closing,
      openedSec: position.openedSec,
      closedSec: this.sec,
      entryUnderlying: position.entryUnderlying,
      exitUnderlying: this.underlying,
      reason,
    };
    this.account.trades.push(trade);
    this.closed.push(trade);
    position.contracts -= contracts;
    if (position.contracts > 0) return;
    this.positions = this.positions.filter((p) => p !== position);
    for (const order of this.orders) {
      if (order.status === 'working' && order.positionId === position.id) {
        order.status = 'cancelled';
      }
    }
  }

  /** Triggered stops and targets become market orders, filled the next second. */
  private checkExits(): void {
    const index = this.tape.secIndex.get(this.day) as Uint32Array;
    // Rows of one second are ordered by price.
    const first = index[this.sec] as number;
    const end = index[this.sec + 1] as number;
    const low = end > first ? (this.tape.price[first] as Tick) : this.underlying;
    const high = end > first ? (this.tape.price[end - 1] as Tick) : this.underlying;
    for (const p of this.positions) {
      const reached = (exit: ArmedExit | undefined, kind: 'stop' | 'target') => {
        if (!exit) return false;
        if (exit.on === 'underlying') {
          return exit.from === 1 ? high >= exit.price : low <= exit.price;
        }
        const value = this.quote(p.legs).bid;
        return kind === 'stop' ? value <= exit.price : value >= exit.price;
      };
      // If one second reaches both, assume the worse.
      const reason = reached(p.stop, 'stop')
        ? 'stop'
        : reached(p.target, 'target')
          ? 'target'
          : null;
      if (!reason) continue;
      // One cancels the other.
      p.stop = undefined;
      p.target = undefined;
      this.place({
        action: 'close',
        legs: p.legs,
        contracts: p.contracts,
        positionId: p.id,
        reason,
        exits: {},
      });
    }
  }

  private armAll({ stop, target }: Exits, legs: readonly Leg[], limit?: Cents): ArmedExits {
    return {
      stop: stop && this.arm(stop, 'stop', legs, limit),
      target: target && this.arm(target, 'target', legs, limit),
    };
  }

  /**
   * Refuses a level that is already reached or on the wrong side: it would fire
   * at once, or never when meant to. Levels are compared with the price now, so
   * a stop can be moved past the entry to lock in a gain.
   */
  private arm(exit: Exit, kind: 'stop' | 'target', legs: readonly Leg[], limit?: Cents): ArmedExit {
    if (!Number.isInteger(exit.price)) throw new OrderError('A stop or target is a whole number');
    if (exit.on === 'underlying') {
      // A stop is against the position's direction, a target with it.
      const from = (kind === 'target' ? bias(legs) : -bias(legs)) as 1 | -1;
      // A level far below the price is most likely the option's, typed in the
      // wrong box: on the right side of it, but never reached in a day.
      const premium = exit.price < this.underlying / 10;
      if (premium || (exit.price - this.underlying) * from <= 0) {
        this.refuseLevel(kind, from, premium);
      }
      return { ...exit, from };
    }
    const quote = this.quote(legs);
    // A resting limit order will be worth about its limit when it fills.
    const value = limit !== undefined && limit < quote.ask ? limit : quote.bid;
    if (kind === 'stop' ? exit.price >= value : exit.price <= value) {
      const now = (Math.abs(value) / 100).toFixed(2);
      // A credit spread's value is what it costs to close: the other way round.
      const side = (kind === 'stop') === value >= 0 ? 'below' : 'above';
      const what = value >= 0 ? 'the option' : 'the cost to close';
      throw new OrderError(`A ${kind} on ${what} goes ${side} ${now}, where it is now`);
    }
    return { ...exit, from: 1 };
  }

  private refuseLevel(kind: 'stop' | 'target', from: 1 | -1, premium: boolean): never {
    const now = (this.underlying * this.config.tickSize).toFixed(2);
    const { symbol } = this.config;
    throw new OrderError(
      `A ${kind} on ${symbol} for this position goes ${from === 1 ? 'above' : 'below'} ` +
        `${now}, where it is now` +
        (premium ? `. To watch the option's price, switch ${symbol} to Option` : ''),
    );
  }

  private position(id: number): Position {
    const position = this.positions.find((p) => p.id === id);
    if (!position) throw new OrderError('That position is closed');
    return position;
  }

  private fees(legs: readonly Leg[], contracts: number): Cents {
    return this.account.commission * legs.length * contracts;
  }

  /** Distance between a spread's strikes, per share. */
  private width(legs: readonly Leg[]): Cents {
    return legs.length === 2
      ? toCents(this.config, Math.abs((legs[0] as Leg).strike - (legs[1] as Leg).strike))
      : 0;
  }

  /** Cash needed to open: the debit, or a credit spread's largest loss. */
  cost(legs: readonly Leg[], contracts: number, price: Cents): Cents {
    const perShare = price >= 0 ? price : this.width(legs) + price;
    return perShare * CONTRACT_SIZE * contracts + this.fees(legs, contracts);
  }

  private checkTime(): void {
    if (this.over) throw new OrderError('The session has ended');
    if (this.sec < 0) throw new OrderError('Start the session first');
  }

  private checkContracts(contracts: number): void {
    if (!Number.isInteger(contracts) || contracts < 1) {
      throw new OrderError('Contracts must be a whole number, 1 or more');
    }
  }

  private checkLegs(legs: readonly Leg[]): void {
    if (!tradesOptions(this.config, this.underlying)) {
      throw new OrderError('Share trading is not available yet');
    }
    const [a, b] = legs;
    const single = legs.length === 1 && a?.side === 1;
    const vertical =
      legs.length === 2 &&
      a !== undefined &&
      b !== undefined &&
      a.type === b.type &&
      a.strike !== b.strike &&
      a.side !== b.side;
    if (!single && !vertical) throw new OrderError('Only long options and vertical spreads');
  }
}
