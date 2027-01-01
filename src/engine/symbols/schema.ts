/**
 * The settings-file format for one symbol (HANDOFF §4, §12).
 *
 * `symbols/<sym>.json` is checked against this schema when it loads. JSON has no
 * comments, so each field's notes live in its `.describe()` text here.
 */
import { z } from 'zod';
import { VOLUME_BUCKETS } from '../time';
import { isOnTickGrid } from '../price';
import type { ZoneSettings } from '../zones';

/** Tick multipliers the footprint offers (HANDOFF §6.1). */
export const TICK_MULTIPLIERS = [1, 2, 4, 5, 10, 20] as const;

const positiveInt = z.number().int().positive();

/** [min, max] pair of positive integers with min <= max. */
const intRange = z
  .tuple([positiveInt, positiveInt])
  .refine(([lo, hi]) => lo <= hi, { message: 'first value must be <= second value' });

/** A whole number in `[min, max]`, rejected with the rule spelled out. */
const whole = (min: number, max: number) => {
  const error = `must be a whole number from ${min} to ${max}`;
  return z.number({ error }).int({ error }).min(min, { error }).max(max, { error });
};

/** [smallest, largest] percentages, above zero and at most `max`. */
const percentRange = (max: number) => {
  const error = `must be a number above 0 and at most ${max}`;
  const value = z.number({ error }).positive({ error }).max(max, { error });
  return z
    .tuple([value, value])
    .refine(([lo, hi]) => lo <= hi, { message: 'first value must be <= second value' });
};

/** How a level of one strength behaves when price reaches it. */
const reaction = z
  .object({
    hits: whole(2, 100),
    holdPct: whole(0, 100),
    falseBreakPct: whole(0, 100),
    breakoutPct: whole(0, 100),
  })
  .strict()
  .superRefine((r, ctx) => {
    const total = r.holdPct + r.falseBreakPct + r.breakoutPct;
    if (total !== 100) {
      ctx.addIssue({
        code: 'custom',
        message: `holdPct + falseBreakPct + breakoutPct must be exactly 100 (is ${total})`,
      });
    }
  });

const levelReactions = z
  .object({ minor: reaction, major: reaction })
  .strict()
  .superRefine(({ minor, major }, ctx) => {
    if (major.hits <= minor.hits) {
      ctx.addIssue({
        code: 'custom',
        path: ['major', 'hits'],
        message: `must be more than minor.hits (${minor.hits})`,
      });
    }
    if (major.breakoutPct >= minor.breakoutPct) {
      ctx.addIssue({
        code: 'custom',
        path: ['major', 'breakoutPct'],
        message: `must be lower than minor.breakoutPct (${minor.breakoutPct}): a major level is harder to break`,
      });
    }
  });

/** The synthetic option market. It is quoted from the tape and never changes it. */
const options = z
  .object({
    strikeStep: z.number().positive(),
    strikesEachSide: whole(1, 50),
    volatilityMultiplier: z.number().positive().max(10),
    spreadPct: z.number().min(0).max(50),
    minSpread: z.number().positive(),
  })
  .strict()
  .describe(
    '0DTE options: dollars between strikes, strikes listed each side, implied volatility as a multiple of dailyVolatility, and the bid-ask spread (% of premium, at least minSpread dollars).',
  );

export const SymbolConfigSchema = z
  .object({
    symbol: z
      .string()
      .regex(/^[A-Z][A-Z0-9.]{0,9}$/, 'must be an upper-case ticker, e.g. "SPY"')
      .describe('Ticker shown in the symbol box and watermark, e.g. "SPY".'),
    name: z.string().min(1).describe('Full name shown under the watermark.'),
    tickSize: z.number().positive().describe('Price increment in dollars. SPY: 0.01.'),
    startPrice: z
      .number()
      .positive()
      .describe('Price in dollars the oldest history day opens near. Must sit on the tick grid.'),
    avgDailyVolume: positiveInt.describe(
      'Shares per RTH day. Tune so 3min bars land around 85K–400K (Figure 1).',
    ),
    dailyVolatility: z
      .number()
      .positive()
      .max(0.2)
      .describe('Typical daily move as a fraction of price, e.g. 0.008 = 0.8%.'),
    intradayVolumeCurve: z
      .array(z.number().positive())
      .length(VOLUME_BUCKETS)
      .describe(
        `Relative volume for each 15-minute bucket from 09:30 to 16:00 (${VOLUME_BUCKETS} values). U-shaped for equities.`,
      ),
    printSize: z
      .object({ min: positiveInt, mode: positiveInt, max: positiveInt })
      .strict()
      .refine((p) => p.min <= p.mode && p.mode <= p.max, {
        message: 'need min <= mode <= max',
      })
      .describe('Size of an ordinary print in shares: smallest, most common, largest.'),
    institutional: z
      .object({
        clipSizes: z.array(positiveInt).min(1),
        ordersPerCluster: intRange,
      })
      .strict()
      .describe(
        'Large-order clusters: share sizes of each order (Figure 3: 500/600) and orders per cluster.',
      ),
    iceberg: z
      .object({
        totalPctAdv: percentRange(5),
        visiblePctTotal: percentRange(20),
        heldPct: whole(0, 100),
        filledPct: whole(0, 100),
        cancelledPct: whole(0, 100),
        zoneReactionPct: whole(0, 100),
      })
      .strict()
      .superRefine((i, ctx) => {
        const total = i.heldPct + i.filledPct + i.cancelledPct;
        if (total !== 100) {
          ctx.addIssue({
            code: 'custom',
            message: `heldPct + filledPct + cancelledPct must be exactly 100 (is ${total})`,
          });
        }
      })
      .describe(
        'Iceberg (reserve) orders: total as % of avgDailyVolume, visible slice as % of the total (each [smallest, largest]), how iceberg defenses end, and the share of zone reactions with one.',
      ),
    options,
    largeOrders: z
      .object({
        clustersPerHour: whole(0, 60),
        crossesPerHour: whole(0, 60),
        crossSize: z
          .tuple([whole(100, 1_000_000), whole(100, 1_000_000)])
          .refine(([lo, hi]) => lo <= hi, { message: 'first value must be <= second value' }),
      })
      .strict()
      .describe(
        'Large orders outside events: institutional clusters and crosses per hour, and the smallest and largest cross in shares.',
      ),
    levelHitTolerance: whole(0, 10).describe(
      'Wicks ending within this many ticks of a S/R touch line touch it.',
    ),
    wickMinTicks: whole(1, 100).describe('The shortest candle wick that counts as a S/R touch.'),
    zoneMinTicks: whole(1, 500).describe('Narrowest S/R zone, in ticks.'),
    zoneMaxTicks: whole(1, 500).describe(
      'Widest S/R zone, in ticks. Set the limits by how volatile the symbol is.',
    ),
    levelReactions: levelReactions.describe(
      'S/R zones: touches that make a level minor or major, and how often each holds, false-breaks or breaks out.',
    ),
    defaultTickMultiplier: z
      .number()
      .refine((m) => (TICK_MULTIPLIERS as readonly number[]).includes(m), {
        message: `must be one of ${TICK_MULTIPLIERS.join(', ')}`,
      })
      .describe('Ticks per footprint row when the chart opens.'),
  })
  .strict()
  .refine((c) => c.zoneMinTicks <= c.zoneMaxTicks, {
    message: 'must not be above zoneMaxTicks',
    path: ['zoneMinTicks'],
  })
  .refine((c) => isOnTickGrid(c.startPrice, c.tickSize), {
    message: 'startPrice must be a whole number of ticks',
    path: ['startPrice'],
  });

export type SymbolConfig = z.infer<typeof SymbolConfigSchema>;

/**
 * Validates raw parsed JSON. On failure throws an Error that names the file and
 * lists every problem as `field.path: message`.
 */
export function parseSymbolConfig(raw: unknown, source: string): SymbolConfig {
  const result = SymbolConfigSchema.safeParse(raw);
  if (result.success) return result.data;
  const lines = result.error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
    return `  - ${path}: ${issue.message}`;
  });
  throw new Error(`Invalid symbol settings in ${source}:\n${lines.join('\n')}`);
}

/** The symbol's settings for finding S/R zones. */
export function zoneSettings(config: SymbolConfig): ZoneSettings {
  return {
    tolerance: config.levelHitTolerance,
    wickMin: config.wickMinTicks,
    widthMin: config.zoneMinTicks,
    widthMax: config.zoneMaxTicks,
    minHits: config.levelReactions.minor.hits,
  };
}
