import { describe, expect, it } from 'vitest';
import {
  RTH_LAST_SEC,
  RTH_SECONDS,
  TapeBuilder,
  getSymbolConfig,
  type Tick,
} from '../../src/engine';
import { PlaybackController } from '../../src/playback';
import {
  Broker,
  createAccount,
  netQuote,
  optionChain,
  optionQuote,
  resetAccount,
  type Leg,
} from '../../src/trading';

const spy = getSymbolConfig('SPY');

/** A day whose last price follows `path`, with a history day closing at 500.00. */
function market(path: (sec: number) => Tick) {
  const builder = new TapeBuilder();
  const day = (index: number, price: (sec: number) => Tick) => {
    builder.startDay(index);
    for (let sec = 0; sec < RTH_SECONDS; sec++) {
      builder.addSecond(sec, price(sec), [{ price: price(sec), bidVol: 100, askVol: 100 }]);
    }
  };
  day(-1, () => 50_000);
  day(0, path);
  return builder.build();
}

function setup(path: (sec: number) => Tick = () => 50_000, balance?: number, commission = 0) {
  const account = createAccount(balance, commission);
  const broker = new Broker(market(path), spy, account);
  let sec = -1;
  const to = (last: number) => {
    while (sec < last) broker.onSecond(++sec);
  };
  to(0);
  return { broker, account, to };
}

const call = (strike: Tick, side: 1 | -1 = 1): Leg => ({ type: 'call', strike, side });
const put = (strike: Tick, side: 1 | -1 = 1): Leg => ({ type: 'put', strike, side });
const debit = [call(50_000), call(50_200, -1)];
const credit = [put(49_800), put(50_000, -1)];
const first = <T>(list: readonly T[]) => list[0] as T;
/** 500.00, then `price` from second `at` on. */
const step = (at: number, price: Tick) => (sec: number) => (sec < at ? 50_000 : price);

describe('option quotes', () => {
  const chain = optionChain(spy, 50_037, 3600);

  it('lists $1 strikes around the price, bid below ask', () => {
    expect(chain).toHaveLength(21);
    expect([chain[0]?.strike, chain[10]?.strike, chain[20]?.strike]).toEqual([
      49_000, 50_000, 51_000,
    ]);
    for (const row of chain) {
      for (const q of [row.call, row.put]) {
        expect(q.bid).toBeLessThan(q.ask);
        expect(q.bid).toBeGreaterThanOrEqual(0);
      }
      expect(row.call.delta - row.put.delta).toBeCloseTo(1, 6);
    }
  });

  it('keeps put-call parity and loses time value to intrinsic at 16:00', () => {
    const mid = (q: { bid: number; ask: number }) => (q.bid + q.ask) / 2;
    for (const row of chain.slice(7, 14)) {
      expect(Math.abs(mid(row.call) - mid(row.put) - (50_037 - row.strike))).toBeLessThanOrEqual(2);
    }
    const early = optionQuote(spy, 'call', 50_000, 50_000, 0);
    // About 0.4 × price × daily volatility at the money.
    expect(mid(early)).toBeGreaterThan(145);
    expect(mid(early)).toBeLessThan(175);
    expect(mid(optionQuote(spy, 'call', 50_000, 50_000, 20_000))).toBeLessThan(mid(early));
    expect(optionQuote(spy, 'put', 50_100, 50_000, RTH_LAST_SEC)).toMatchObject({
      bid: 100,
      ask: 100,
    });
  });
});

describe('orders', () => {
  it('fills a market order the next second, at the ask, and closes at the bid', () => {
    const { broker, account, to } = setup();
    const order = broker.open([call(50_000)], 2);
    expect(order.status).toBe('working');
    to(1);
    const ask = optionQuote(spy, 'call', 50_000, 50_000, 1).ask;
    expect(order).toMatchObject({ status: 'filled', filledSec: 1, price: ask });
    expect(account.cash).toBe(2_500_000 - ask * 200);
    const position = first(broker.positions);
    expect(broker.equity).toBe(2_500_000 + broker.openPnl(position));
    broker.close(position.id, { contracts: 1 });
    to(2);
    expect(broker.positions[0]?.contracts).toBe(1);
    const bid = optionQuote(spy, 'call', 50_000, 50_000, 2).bid;
    expect(account.trades[0]).toMatchObject({ contracts: 1, pnl: (bid - ask) * 100 });
  });

  it('holds a limit until the quote reaches it, both ways', () => {
    const { broker, account, to } = setup(step(60, 50_200));
    const now = optionQuote(spy, 'call', 50_000, 50_000, 0).ask;
    const order = broker.open([call(50_000)], 1, { limit: now - 60 });
    to(100);
    expect(order.status).toBe('working');
    const later = broker.open([call(50_000)], 1, { limit: 400 });
    to(101);
    expect(later.status).toBe('filled');
    const exit = broker.close(first(broker.positions).id, { limit: 5_000 });
    to(200);
    expect(exit.status).toBe('working');
    broker.cancel(exit.id);
    broker.cancel(order.id);
    expect([exit.status, order.status]).toEqual(['cancelled', 'cancelled']);
    expect(account.trades).toEqual([]);
  });

  it('opens and closes debit and credit spreads at one net price', () => {
    const { broker, account, to } = setup(step(10, 50_300));
    const paid = netQuote(spy, debit, 50_000, 1).ask;
    const received = netQuote(spy, credit, 50_000, 1).ask;
    expect(paid).toBeGreaterThan(0);
    expect(received).toBeLessThan(0);
    broker.open(debit, 1);
    broker.open(credit, 1);
    to(20);
    for (const p of [...broker.positions]) broker.close(p.id);
    to(21);
    expect(account.trades.map((t) => [t.entry, t.pnl > 0])).toEqual([
      [paid, true],
      [received, true],
    ]);
    expect(account.cash).toBe(2_500_000 + account.trades.reduce((sum, t) => sum + t.pnl, 0));
  });

  it('charges commission per contract and leg, each way', () => {
    const { broker, account, to } = setup(undefined, undefined, 65);
    broker.open(debit, 3);
    to(1);
    broker.close(first(broker.positions).id);
    to(2);
    const trade = first(account.trades);
    expect(account.cash).toBe(2_500_000 + trade.pnl);
    expect(trade.pnl).toBe((trade.exit - trade.entry) * 300 - 2 * 65 * 2 * 3);
  });

  it('rejects what the account cannot pay for', () => {
    const { broker, account, to } = setup(undefined, 30_000);
    expect(() => broker.open([call(50_000)], 10)).toThrow(/Not enough buying power/);
    // A $2 wide credit spread ties up its width less the credit.
    expect(() => broker.open(credit, 3)).toThrow(/Not enough buying power/);
    broker.open(credit, 1);
    expect(broker.buyingPower).toBeLessThan(30_000);
    to(1);
    const entry = first(broker.positions).entry;
    expect(broker.buyingPower).toBe(account.cash - 20_000);
    expect(account.cash).toBe(30_000 - entry * 100);
  });

  it('rejects what is not a long option or a vertical', () => {
    const { broker } = setup();
    expect(() => broker.open([call(50_000, -1)], 1)).toThrow(/Only long options/);
    expect(() => broker.open([call(50_000), put(50_100, -1)], 1)).toThrow(/Only long options/);
    expect(() => broker.open([call(50_000)], 0)).toThrow(/Contracts/);
    expect(() =>
      new Broker(
        market(() => 50_000),
        spy,
        createAccount(),
      ).open(debit, 1),
    ).toThrow(/Start the session/);
  });

  it('resets the account', () => {
    const { broker, account, to } = setup();
    broker.open([call(50_000)], 1);
    to(1);
    broker.endSession();
    resetAccount(account, 100_000);
    expect(account).toEqual(createAccount(100_000));
  });
});

describe('flatten', () => {
  it.each([
    ['a single option', [call(50_000)]],
    ['a debit spread', debit],
    ['a credit spread', credit],
  ])('closes %s at market in one order', (_, legs) => {
    const { broker, account, to } = setup();
    broker.open(legs, 2, { stop: { on: 'underlying', price: 49_000 } });
    to(1);
    const { id } = first(broker.positions);
    const resting = broker.close(id, { limit: 100_000 });
    broker.flatten(id);
    broker.flatten(id);
    expect(resting.status).toBe('cancelled');
    expect(broker.orders.filter((o) => o.status === 'working')).toHaveLength(1);
    to(2);
    expect(broker.positions).toEqual([]);
    expect(account.trades).toMatchObject([{ contracts: 2, closedSec: 2, reason: 'order' }]);
  });

  it('all: leaves no position and no working order', () => {
    const { broker, account, to } = setup();
    broker.open([call(50_000)], 1);
    broker.open(credit, 1);
    to(1);
    const waiting = broker.open([put(50_000)], 1, { limit: 0 });
    broker.flattenAll();
    to(2);
    expect(broker.positions).toEqual([]);
    expect(broker.orders.filter((o) => o.status === 'working')).toEqual([]);
    expect(waiting.status).toBe('cancelled');
    expect(account.trades).toHaveLength(2);
  });
});

describe('stops and targets', () => {
  it('watch the underlying, and one cancels the other', () => {
    const { broker, account, to } = setup(step(30, 49_900));
    broker.open([call(50_000)], 1, {
      stop: { on: 'underlying', price: 49_900 },
      target: { on: 'underlying', price: 50_100 },
    });
    to(30);
    expect(broker.positions[0]).toMatchObject({ stop: undefined, target: undefined });
    expect(account.trades).toEqual([]);
    to(31);
    expect(account.trades).toMatchObject([{ reason: 'stop', closedSec: 31 }]);
  });

  it('watch the option price, also for a credit spread', () => {
    const { broker, account, to } = setup(step(30, 50_900));
    broker.open(credit, 1);
    to(1);
    const { id, entry } = first(broker.positions);
    // Buy it back for a third of the credit: closing pays, so it is negative.
    broker.setExits(id, { target: { on: 'premium', price: Math.round(entry / 3) } });
    to(40);
    expect(account.trades).toMatchObject([{ reason: 'target' }]);
  });

  it('trigger in order during a 10-minute catch-up', () => {
    // Up through one target at minute 3, down through a stop at minute 6.
    const path = (sec: number) => (sec < 180 ? 50_000 : sec < 360 ? 50_100 : 49_900);
    const account = createAccount();
    const broker = new Broker(market(path), spy, account);
    let now = 0;
    const controller = new PlaybackController({
      now: () => now,
      setTimer: () => 0,
      clearTimer: () => {},
      visibility: null,
    });
    controller.subscribe('fills', broker);
    controller.start();
    broker.open([call(50_000)], 1, { target: { on: 'underlying', price: 50_100 } });
    broker.open([call(50_100)], 1, { stop: { on: 'underlying', price: 49_900 } });
    now = 600_000;
    controller.sync();
    expect(account.trades.map((t) => [t.reason, t.closedSec])).toEqual([
      ['target', 181],
      ['stop', 361],
    ]);
  });
});

describe('levels that could not work', () => {
  const spyAt = (price: Tick) => ({ on: 'underlying' as const, price });
  const option = (price: number) => ({ on: 'premium' as const, price });

  it.each([
    ['a call', [call(50_000)], 49_900, 50_100],
    ['a put', [put(50_000)], 50_100, 49_900],
    ['a debit call spread', debit, 49_900, 50_100],
    ['a credit put spread', credit, 49_900, 50_100],
  ])('on the underlying, for %s', (_, legs, stop, target) => {
    const { broker } = setup();
    expect(() => broker.open(legs, 1, { stop: spyAt(target) })).toThrow(/stop on SPY/);
    expect(() => broker.open(legs, 1, { target: spyAt(stop) })).toThrow(/target on SPY/);
    expect(() => broker.open(legs, 1, { stop: spyAt(50_000) })).toThrow(/stop on SPY/);
    // A bad level blocks the whole order.
    expect(broker.orders).toEqual([]);
    broker.open(legs, 1, { stop: spyAt(stop), target: spyAt(target) });
    expect(broker.orders).toHaveLength(1);
  });

  it('refuses a premium typed as a SPY level, and suggests Option', () => {
    const { broker } = setup();
    // 1.20 is below the price, where a call's stop goes, but is never reached.
    expect(() => broker.open([call(50_000)], 1, { stop: spyAt(120) })).toThrow(/to Option/);
    expect(() => broker.open([put(50_000)], 1, { target: spyAt(250) })).toThrow(/to Option/);
    expect(broker.orders).toEqual([]);
  });

  it('on the option price, and a refused change keeps what was set', () => {
    const { broker, to } = setup();
    broker.open([call(50_000)], 1);
    to(1);
    const { id } = first(broker.positions);
    const value = broker.quote([call(50_000)]).bid;
    broker.setExits(id, { stop: option(value - 10) });
    expect(() => broker.setExits(id, { stop: option(value) })).toThrow(/below/);
    expect(() => broker.setExits(id, { target: option(value - 1) })).toThrow(/above/);
    expect(first(broker.positions).stop?.price).toBe(value - 10);
  });

  it('words a credit spread as the cost to close', () => {
    const { broker } = setup();
    const value = broker.quote(credit).bid;
    expect(() => broker.open(credit, 1, { stop: option(value + 1) })).toThrow(
      /cost to close goes above/,
    );
    broker.open(credit, 1, { stop: option(value - 50), target: option(value + 50) });
  });

  it('measures a resting limit order from its limit', () => {
    const { broker } = setup();
    const { bid } = broker.quote([call(50_000)]);
    const limit = bid - 40;
    broker.open([call(50_000)], 1, { limit, target: option(limit + 20), stop: option(limit - 20) });
    expect(() => broker.open([call(50_000)], 1, { limit, stop: option(limit + 1) })).toThrow();
  });

  it('lets a stop be moved past the entry to keep a gain', () => {
    const { broker, to } = setup(step(30, 50_200));
    broker.open([call(50_000)], 1);
    to(30);
    const { id, entry } = first(broker.positions);
    broker.setExits(id, { stop: option(Math.ceil(entry) + 10) });
    broker.setExits(id, { stop: spyAt(50_100) });
  });
});

describe('end of the session', () => {
  it('settles at intrinsic value at 16:00 and expires working orders', () => {
    const { broker, account, to } = setup(step(100, 50_150));
    broker.open([call(50_000)], 1);
    broker.open(credit, 1);
    const waiting = broker.open([put(50_000)], 1, { limit: 0 });
    to(RTH_LAST_SEC);
    expect(account.trades.map((t) => [t.reason, t.exit])).toEqual([
      ['expiry', 150],
      ['expiry', 0],
    ]);
    expect(broker.positions).toEqual([]);
    expect(waiting.status).toBe('expired');
    expect(() => broker.open(debit, 1)).toThrow(/ended/);
  });

  it('closes at the quote when playback is stopped', () => {
    const { broker, account, to } = setup();
    broker.open([call(50_000)], 1);
    const waiting = broker.open([put(50_000)], 1, { limit: 1 });
    to(5);
    broker.onState('ended');
    expect(account.trades).toMatchObject([
      { reason: 'session_end', exit: optionQuote(spy, 'call', 50_000, 50_000, 5).bid },
    ]);
    expect(waiting.status).toBe('cancelled');
  });
});
