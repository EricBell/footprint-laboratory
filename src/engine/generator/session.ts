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
import type { MarketEvent } from './events';
import { addDayFlow } from './flow';
import { dailyMoveTicks, pricePath, type PlacedEvent } from './pricePath';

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
  /** The hidden answer key (R26), oldest first. The chart never shows it. */
  events: MarketEvent[];
}

export function generateSession(seed: number, config: SymbolConfig, playDate: string): SessionData {
  const builder = new TapeBuilder(ROWS_PER_DAY * (HISTORY_DAYS + 1));
  const days: SessionDay[] = [];
  let previousClose: Tick | null = null;
  const placed: { day: number; event: PlacedEvent }[] = [];
  sessionDates(playDate, HISTORY_DAYS).forEach((date, i) => {
    const dayIndex = i - HISTORY_DAYS;
    const priceRng = substream(seed, `price/day${dayIndex}`);
    const open: Tick =
      previousClose === null
        ? toTicks(config.startPrice, config.tickSize)
        : previousClose +
          Math.round(priceRng.normal() * dailyMoveTicks(config, previousClose) * GAP_SHARE);
    const path = pricePath(
      config,
      open,
      priceRng,
      substream(seed, `plan/day${dayIndex}`),
      substream(seed, `events/day${dayIndex}`),
    );
    placed.push(...path.events.map((event) => ({ day: dayIndex, event })));
    builder.startDay(dayIndex);
    addDayFlow(
      builder,
      config,
      path,
      substream(seed, `flow/day${dayIndex}`),
      substream(seed, `pressure/day${dayIndex}`),
      substream(seed, `finished/day${dayIndex}`),
    );
    const close = path.price[RTH_SECONDS - 1] as Tick;
    days.push({ dayIndex, date, open, close });
    previousClose = close;
  });
  const tape = builder.build();
  return {
    events: placed.map(({ day, event }, id) => logEvent(tape, id, day, event)),
    seed,
    symbol: config.symbol,
    generatorVersion: GENERATOR_VERSION,
    days,
    tape,
  };
}

/** The log entry of a scripted event, with facts read back from the tape. */
function logEvent(tape: Tape, id: number, day: number, event: PlacedEvent): MarketEvent {
  const { script, sec, type } = event;
  const startSec = sec + script.start;
  const revealSec = sec + script.reveal;
  const index = tape.secIndex.get(day) as Uint32Array;
  let bidVol = 0;
  let askVol = 0;
  for (let i = index[startSec] as number; i < (index[revealSec + 1] as number); i++) {
    bidVol += tape.bidVol[i] as number;
    askVol += tape.askVol[i] as number;
  }
  return {
    id,
    day,
    type,
    startSec,
    endSec: sec + script.seconds.length - 1,
    revealSec,
    price: script.price,
    direction: script.direction === 1 ? 'up' : 'down',
    // Over the signature: startSec to revealSec.
    facts: {
      ...script.facts,
      seconds: revealSec - startSec + 1,
      volume: bidVol + askVol,
      bidVolume: bidVol,
      askVolume: askVol,
      delta: askVol - bidVol,
    },
    // Only the session day is played, so only its events can be asked about.
    drillable: day === 0,
  };
}
