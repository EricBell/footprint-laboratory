/** Opening range high and low: the prices from 09:30:00 up to the chosen end (HANDOFF §6.3). */
import { RTH_LAST_SEC, type Tape, type Tick } from '../../engine';

export const OPENING_RANGE_SECONDS = 15 * 60;

export interface OpeningRange {
  high: Tick;
  low: Tick;
  /** False while the range is still forming: before its end. */
  complete: boolean;
}

/**
 * The range of the first `length` seconds, as seen at second `sec` of `day`;
 * null before the first trade.
 */
export function openingRange(
  tape: Tape,
  day: number,
  sec: number,
  length = OPENING_RANGE_SECONDS,
): OpeningRange | null {
  const index = tape.secIndex.get(day);
  if (!index) throw new RangeError(`day ${day} is not on the tape`);
  if (sec < 0) return null;
  const end = index[Math.min(sec + 1, length)] as number;
  let high = -Infinity;
  let low = Infinity;
  for (let i = index[0] as number; i < end; i++) {
    const price = tape.price[i] as Tick;
    high = Math.max(high, price);
    low = Math.min(low, price);
  }
  if (high === -Infinity) return null;
  return {
    high,
    low, // A range ending at 16:00 is complete with the day's last second.
    complete: sec >= Math.min(length, RTH_LAST_SEC),
  };
}
