/** Typed dollar amounts → the broker's whole ticks and signed cents. */
import { toTicks, type SymbolConfig } from '../../engine';
import { isCredit, type Exit, type Leg } from '../../trading';

export interface ExitInput {
  on: Exit['on'];
  /** Dollars as typed; blank for none. */
  value: string;
}

export const NO_EXIT: ExitInput = { on: 'underlying', value: '' };

/** A positive dollar amount, or nothing. */
export function dollars(text: string): number | undefined {
  const value = Number(text);
  return text.trim() !== '' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** A net premium as typed (always positive) with the position's sign. */
export const signedPremium = (legs: readonly Leg[], amount: number) =>
  Math.round(amount * 100) * (isCredit(legs) ? -1 : 1);

export function toExit(
  config: SymbolConfig,
  legs: readonly Leg[],
  { on, value }: ExitInput,
): Exit | undefined {
  const amount = dollars(value);
  if (amount === undefined) return undefined;
  const price =
    on === 'underlying' ? toTicks(amount, config.tickSize) : signedPremium(legs, amount);
  return { on, price };
}

/** The other way, to fill a box with what is set. */
export function fromExit(config: SymbolConfig, exit: Exit | undefined): ExitInput {
  if (!exit) return NO_EXIT;
  const value =
    exit.on === 'underlying' ? exit.price * config.tickSize : Math.abs(exit.price) / 100;
  return { on: exit.on, value: value.toFixed(2) };
}
