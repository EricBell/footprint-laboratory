/** Exponential moving average (HANDOFF §6.3). */
export const DEFAULT_EMA_PERIOD = 9;

/**
 * One value per close, oldest first, weighted 2 / (period + 1) and seeded with
 * the first close. The last value follows the forming bar's current close.
 */
export function ema(closes: readonly number[], period: number): number[] {
  const weight = 2 / (period + 1);
  const values: number[] = [];
  for (const close of closes) {
    const previous = values.at(-1) ?? close;
    values.push(previous + weight * (close - previous));
  }
  return values;
}
