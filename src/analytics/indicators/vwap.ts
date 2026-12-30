/** Volume-weighted average price of one day, from exact tape prices (HANDOFF §6.3). */
import { RTH_SECONDS, type Tape } from '../../engine';

const cache = new WeakMap<Tape, Map<number, Float64Array>>();

/**
 * The VWAP in ticks after each second of `day`, counting from the open; NaN
 * before the first trade. Entry `s` uses nothing later than second `s`. Built
 * once per tape and day.
 */
export function vwapBySecond(tape: Tape, day: number): Float64Array {
  let days = cache.get(tape);
  if (!days) cache.set(tape, (days = new Map()));
  let values = days.get(day);
  if (values) return values;
  const index = tape.secIndex.get(day);
  if (!index) throw new RangeError(`day ${day} is not on the tape`);
  values = new Float64Array(RTH_SECONDS);
  let amount = 0;
  let volume = 0;
  for (let sec = 0; sec < RTH_SECONDS; sec++) {
    for (let i = index[sec] as number; i < (index[sec + 1] as number); i++) {
      const shares = (tape.bidVol[i] as number) + (tape.askVol[i] as number);
      amount += (tape.price[i] as number) * shares;
      volume += shares;
    }
    values[sec] = amount / volume;
  }
  days.set(day, values);
  return values;
}
