/** The one account (HANDOFF §10). It outlives sessions; money is whole cents. */
import type { Tick } from '../engine';
import type { Cents, Leg } from './pricing';

/** Shares per option contract. */
export const CONTRACT_SIZE = 100;
export const DEFAULT_STARTING_BALANCE: Cents = 25_000 * 100;

export type CloseReason = 'order' | 'stop' | 'target' | 'expiry' | 'session_end';

export interface Trade {
  legs: Leg[];
  contracts: number;
  /** Net cents per share; negative for a credit. */
  entry: number;
  exit: Cents;
  /** After commissions. */
  pnl: Cents;
  openedSec: number;
  closedSec: number;
  /** The underlying at entry and exit. */
  entryUnderlying: Tick;
  exitUnderlying: Tick;
  reason: CloseReason;
}

export interface Account {
  startingBalance: Cents;
  cash: Cents;
  /** Per contract, per leg, each way. */
  commission: Cents;
  /** Closed trades, oldest first. */
  trades: Trade[];
}

export function createAccount(
  startingBalance: Cents = DEFAULT_STARTING_BALANCE,
  commission: Cents = 0,
): Account {
  for (const [name, value] of Object.entries({ startingBalance, commission })) {
    if (!Number.isInteger(value) || value < 0) {
      throw new RangeError(`${name} must be a whole number of cents, 0 or more`);
    }
  }
  return { startingBalance, cash: startingBalance, commission, trades: [] };
}

/** Back to the starting balance with no history. */
export function resetAccount(account: Account, startingBalance = account.startingBalance): void {
  Object.assign(account, createAccount(startingBalance, account.commission));
}
