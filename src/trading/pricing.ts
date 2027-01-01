/**
 * The synthetic 0DTE option market (HANDOFF §10): Black-Scholes with no rates,
 * from the underlying's last price and the share of the day left. Premiums and
 * money are whole cents per share; strikes are underlying ticks.
 */
import { RTH_SECONDS, type SymbolConfig, type Tick } from '../engine';

export type OptionType = 'call' | 'put';
export type Cents = number;

export interface Quote {
  bid: Cents;
  ask: Cents;
}

export interface OptionQuote extends Quote {
  type: OptionType;
  strike: Tick;
  /** 0..1 for calls, -1..0 for puts. */
  delta: number;
}

/** An underlying above this is traded through its options; otherwise its shares. */
export const OPTIONS_ABOVE_DOLLARS = 50;

export const tradesOptions = (config: SymbolConfig, price: Tick) =>
  price * config.tickSize > OPTIONS_ABOVE_DOLLARS;

/** Underlying ticks → cents. */
export const toCents = (config: SymbolConfig, ticks: Tick): Cents =>
  Math.round(ticks * config.tickSize * 100);

/** The standard normal distribution (Abramowitz and Stegun 26.2.17). */
function normal(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const poly =
    t *
    (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const tail = (Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI)) * poly;
  return x >= 0 ? 1 - tail : tail;
}

/** What an option is worth at expiry. */
export function intrinsic(
  config: SymbolConfig,
  type: OptionType,
  strike: Tick,
  price: Tick,
): Cents {
  return toCents(config, Math.max(0, type === 'call' ? price - strike : strike - price));
}

/** One option at the end of second `sec` of the day, with the underlying at `price`. */
export function optionQuote(
  config: SymbolConfig,
  type: OptionType,
  strike: Tick,
  price: Tick,
  sec: number,
): OptionQuote {
  const left = Math.max(0, RTH_SECONDS - 1 - sec) / RTH_SECONDS;
  // One standard deviation of the move still to come.
  const sigma = config.dailyVolatility * config.options.volatilityMultiplier * Math.sqrt(left);
  const call = type === 'call';
  if (sigma === 0) {
    const value = intrinsic(config, type, strike, price);
    const delta = value > 0 ? (call ? 1 : -1) : 0;
    return { type, strike, delta, bid: value, ask: value };
  }
  const d1 = Math.log(price / strike) / sigma + sigma / 2;
  const d2 = d1 - sigma;
  const callValue = price * normal(d1) - strike * normal(d2);
  // Put-call parity with no rates.
  const value = call ? callValue : callValue - price + strike;
  const mid = Math.max(0, value * config.tickSize * 100);
  const { spreadPct, minSpread } = config.options;
  const spread = Math.max(Math.round(minSpread * 100), Math.round((mid * spreadPct) / 100));
  const bid = Math.max(0, Math.round(mid - spread / 2));
  return { type, strike, delta: call ? normal(d1) : normal(d1) - 1, bid, ask: bid + spread };
}

export interface ChainRow {
  strike: Tick;
  call: OptionQuote;
  put: OptionQuote;
}

/** The strikes around the price, lowest first. */
export function optionChain(config: SymbolConfig, price: Tick, sec: number): ChainRow[] {
  const step = Math.round(config.options.strikeStep / config.tickSize);
  const middle = Math.round(price / step) * step;
  const side = config.options.strikesEachSide;
  return Array.from({ length: 2 * side + 1 }, (_, i) => {
    const strike = middle + (i - side) * step;
    return {
      strike,
      call: optionQuote(config, 'call', strike, price, sec),
      put: optionQuote(config, 'put', strike, price, sec),
    };
  });
}

/** One contract bought (+1) or sold (-1). */
export interface Leg {
  type: OptionType;
  strike: Tick;
  side: 1 | -1;
}

/**
 * The net price of a position: `ask` to open it, `bid` to close it. A credit
 * spread's are negative: opening it receives money.
 */
export function netQuote(
  config: SymbolConfig,
  legs: readonly Leg[],
  price: Tick,
  sec: number,
): Quote {
  let bid = 0;
  let ask = 0;
  for (const leg of legs) {
    const quote = optionQuote(config, leg.type, leg.strike, price, sec);
    bid += leg.side === 1 ? quote.bid : -quote.ask;
    ask += leg.side === 1 ? quote.ask : -quote.bid;
  }
  return { bid, ask };
}

/** 1 if the position gains when the underlying rises, -1 if when it falls. */
export function bias(legs: readonly Leg[]): 1 | -1 {
  const [a, b] = legs as [Leg, Leg?];
  if (!b) return a.type === 'call' ? 1 : -1;
  const [long, short] = a.side === 1 ? [a, b] : [b, a];
  return long.strike < short.strike ? 1 : -1;
}

/** True for a vertical that receives money when opened. */
export function isCredit(legs: readonly Leg[]): boolean {
  if (legs.length < 2) return false;
  // Calls are cheaper at higher strikes and puts at lower ones.
  return bias(legs) !== (legs[0]?.type === 'call' ? 1 : -1);
}

/** `737 C`, or `735/737 C` with the bought strike first. */
export function describeLegs(config: SymbolConfig, legs: readonly Leg[]): string {
  const strikes = [...legs]
    .sort((a, b) => b.side - a.side)
    .map((leg) => toCents(config, leg.strike) / 100);
  return `${strikes.join('/')} ${legs[0]?.type === 'call' ? 'C' : 'P'}`;
}
