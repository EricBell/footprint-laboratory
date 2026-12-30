/**
 * Session assembly (HANDOFF §5.1 step 5): the history days and the session day,
 * each opening near the previous close.
 *
 * The data is a function of (seed, symbol settings, GENERATOR_VERSION) only.
 * `playDate` just labels the days.
 */
import { toTicks, type Tick } from '../price';
import { substream } from '../rng';
import type { SymbolConfig } from '../symbols/schema';
import { TapeBuilder, type Tape } from '../tape';
import { RTH_SECONDS, sessionDates } from '../time';
import { GENERATOR_VERSION } from '../version';
import { addDayFlow } from './flow';
import { dailyMoveTicks, pricePath } from './pricePath';

export const HISTORY_DAYS = 5;
/** Overnight gap (standard deviation) as a fraction of the daily move. */
const GAP_SHARE = 0.3;
/** Roughly the rows one day produces, to size the tape up front. */
const ROWS_PER_DAY = 3 * RTH_SECONDS;

export interface SessionDay {
  /** -HISTORY_DAYS..-1 for history, 0 for the session day. */
  dayIndex: number;
  date: string;
  open: Tick;
  close: Tick;
}

export interface SessionData {
  seed: number;
  symbol: string;
  generatorVersion: string;
  days: SessionDay[];
  tape: Tape;
}

export function generateSession(seed: number, config: SymbolConfig, playDate: string): SessionData {
  const builder = new TapeBuilder(ROWS_PER_DAY * (HISTORY_DAYS + 1));
  const days: SessionDay[] = [];
  let previousClose: Tick | null = null;
  sessionDates(playDate, HISTORY_DAYS).forEach((date, i) => {
    const dayIndex = i - HISTORY_DAYS;
    const priceRng = substream(seed, `price/day${dayIndex}`);
    const open: Tick =
      previousClose === null
        ? toTicks(config.startPrice, config.tickSize)
        : previousClose +
          Math.round(priceRng.normal() * dailyMoveTicks(config, previousClose) * GAP_SHARE);
    const path = pricePath(config, open, priceRng);
    builder.startDay(dayIndex);
    addDayFlow(
      builder,
      config,
      path,
      substream(seed, `flow/day${dayIndex}`),
      substream(seed, `pressure/day${dayIndex}`),
      substream(seed, `finished/day${dayIndex}`),
    );
    const close = path[RTH_SECONDS - 1] as Tick;
    days.push({ dayIndex, date, open, close });
    previousClose = close;
  });
  return {
    seed,
    symbol: config.symbol,
    generatorVersion: GENERATOR_VERSION,
    days,
    tape: builder.build(),
  };
}
