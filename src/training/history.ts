/** One finished run of a session, enough to play it again. */
import { z } from 'zod';
import { SavedTrade } from '../trading';
import { EVENT_TYPES } from '../engine';

export const HISTORY_KEY = 'history';
/** Only this many records are kept, the newest. */
export const MAX_RECORDS = 100;

const answer = z.enum([...EVENT_TYPES, 'nothing']);

const sessionRecord = z.object({
  id: z.number(),
  seed: z.number(),
  symbol: z.string(),
  /** The date it was played. */
  date: z.string(),
  generatorVersion: z.string(),
  /** The last second that was played. */
  endSec: z.number().int(),
  trades: z.array(SavedTrade),
  /** The scheduled drills answered in this run. */
  answers: z.array(
    z.object({ sec: z.number().int(), price: z.number().int(), answer, chosen: answer }),
  ),
});

export type SessionRecord = z.infer<typeof sessionRecord>;
export const SavedHistory = z.array(sessionRecord);

/** The seconds of a record worth jumping to: events, entries, exits and drills. */
export function marks(record: SessionRecord, eventSecs: readonly number[]): number[] {
  const all = [
    ...eventSecs,
    ...record.trades.flatMap((t) => [t.openedSec, t.closedSec]),
    ...record.answers.map((a) => a.sec),
  ];
  return [...new Set(all)].filter((sec) => sec <= record.endSec).sort((a, b) => a - b);
}
