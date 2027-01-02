/** Saved drill answers and the on/off switch, and how they are scored. */
import { z } from 'zod';
import { EVENT_TYPES } from '../engine';

export const DRILLS_KEY = 'drills';

const answer = z.enum([...EVENT_TYPES, 'nothing']);
const record = z.object({
  mode: z.enum(['scheduled', 'practice']),
  seed: z.number(),
  sec: z.number().int(),
  answer,
  chosen: answer,
});
export type DrillRecord = z.infer<typeof record>;

export const SavedDrills = z.object({ enabled: z.boolean(), records: z.array(record) });

export interface Score {
  right: number;
  asked: number;
}

export const score = (records: readonly DrillRecord[]): Score => ({
  right: records.filter((r) => r.chosen === r.answer).length,
  asked: records.length,
});
