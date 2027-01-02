/** What a saved closed trade looks like, for reading it back. */
import { z } from 'zod';

const leg = z.object({
  type: z.enum(['call', 'put']),
  strike: z.number().int(),
  side: z.union([z.literal(1), z.literal(-1)]),
});

export const positionShape = {
  legs: z.array(leg).min(1).max(2),
  contracts: z.number().int().positive(),
  entry: z.number(),
  openedSec: z.number().int(),
  entryUnderlying: z.number().int(),
  session: z.number().optional(),
};

export const SavedTrade = z.object({
  ...positionShape,
  exit: z.number().int(),
  pnl: z.number().int(),
  closedSec: z.number().int(),
  exitUnderlying: z.number().int(),
  reason: z.enum(['order', 'stop', 'target', 'expiry', 'session_end']),
});
