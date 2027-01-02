/** Price scale and axis labels. */
import { RTH_OPEN_CLOCK_SEC, secToClock, type Tick } from '../engine';

/** Maps the ticks `low..high` onto the pixel rows `bottom..top`. */
export interface PriceScale {
  low: number;
  high: number;
  top: number;
  bottom: number;
}

export function priceToY(s: PriceScale, price: number): number {
  return s.bottom - ((price - s.low) / (s.high - s.low)) * (s.bottom - s.top);
}

export function yToPrice(s: PriceScale, y: number): number {
  return s.low + ((s.bottom - y) / (s.bottom - s.top)) * (s.high - s.low);
}

/** Round tick values (steps of 1, 2 or 5 × 10^k) at least `minGap` pixels apart. */
export function priceLabels(s: PriceScale, from: number, to: number, minGap: number): Tick[] {
  const pxPerTick = (s.bottom - s.top) / (s.high - s.low);
  let step = 1;
  for (let decade = 1; step * pxPerTick < minGap; decade *= 10) {
    for (const unit of [1, 2, 5]) {
      step = unit * decade;
      if (step * pxPerTick >= minGap) break;
    }
  }
  const labels: Tick[] = [];
  const first = Math.ceil(yToPrice(s, to) / step) * step;
  for (let price = first; price <= yToPrice(s, from); price += step) labels.push(price);
  return labels;
}

export interface TimeLabel {
  /** Bar index. */
  index: number;
  text: string;
  /** A day's first bar, labelled with the date. */
  day: boolean;
}

const MINUTE_STEPS = [1, 2, 3, 5, 6, 10, 15, 30, 60, 120, 180];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** '2026-12-28' → 'Mon 28'. */
export function dayLabel(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()}`;
}

/** A bar's date and start time: "Mon 28 Dec '26 14:27". */
export function dateTimeLabel(date: string, startSec: number): string {
  const month = MONTHS[new Date(`${date}T00:00:00Z`).getUTCMonth()];
  return `${dayLabel(date)} ${month} '${date.slice(2, 4)} ${secToClock(startSec).slice(0, 5)}`;
}

/**
 * Labels for the bars `[from, to)`: the date at each day's first bar, clock
 * times in between, none closer than `minGap` pixels. Dates win over times.
 */
export function timeLabels(
  bars: readonly { day: number; startSec: number }[],
  from: number,
  to: number,
  barWidth: number,
  dates: ReadonlyMap<number, string>,
  minGap: number,
  barMinutes: number,
): TimeLabel[] {
  const minutes = MINUTE_STEPS.find(
    (m) => m % barMinutes === 0 && (m / barMinutes) * barWidth >= minGap,
  );
  const days: TimeLabel[] = [];
  const times: TimeLabel[] = [];
  for (let index = from; index < to; index++) {
    const bar = bars[index] as { day: number; startSec: number };
    if (index === 0 || bars[index - 1]?.day !== bar.day) {
      days.push({ index, text: dayLabel(dates.get(bar.day) as string), day: true });
    } else if (minutes && (RTH_OPEN_CLOCK_SEC + bar.startSec) % (minutes * 60) === 0) {
      times.push({ index, text: secToClock(bar.startSec).slice(0, 5), day: false });
    }
  }
  const kept: TimeLabel[] = [];
  for (const label of [...days, ...times]) {
    if (kept.every((k) => Math.abs(k.index - label.index) * barWidth >= minGap)) kept.push(label);
  }
  return kept.sort((a, b) => a.index - b.index);
}
