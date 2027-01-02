/** Opening range high and low: the prices of 09:30:00–09:44:59 (HANDOFF §6.3). */
import type { Tape, Tick } from '../../engine';

export const OPENING_RANGE_SECONDS = 15 * 60;

export interface OpeningRange {
  high: Tick;
  low: Tick;
  /** False while the range is still forming: before 09:45:00. */
  complete: boolean;
}

/** As seen at second `sec` of `day`; null before the first trade. */
export function openingRange(tape: Tape, day: number, sec: number): OpeningRange | null {
  const index = tape.secIndex.get(day);
  if (!index) throw new RangeError(`day ${day} is not on the tape`);
  if (sec < 0) return null;
  const end = index[Math.min(sec + 1, OPENING_RANGE_SECONDS)] as number;
  let high = -Infinity;
  let low = Infinity;
  for (let i = index[0] as number; i < end; i++) {
    const price = tape.price[i] as Tick;
    high = Math.max(high, price);
    low = Math.min(low, price);
  }
  if (high === -Infinity) return null;
  return { high, low, complete: sec >= OPENING_RANGE_SECONDS };
}
