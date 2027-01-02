/**
 * Market-time helpers (HANDOFF §4, §7).
 *
 * Inside the engine a time is an integer "session second": seconds since
 * 09:30:00 ET on that day. Regular trading hours (RTH) are 09:30:00–15:59:59,
 * session seconds 0..23399.
 *
 * Dates are 'YYYY-MM-DD' strings handled in UTC, so no time zone or DST
 * change can shift them. They are labels only and never feed the seed.
 */

/** 09:30:00 as seconds after midnight. */
export const RTH_OPEN_CLOCK_SEC = 9 * 3600 + 30 * 60;
/** Length of the RTH session: 6.5 hours. */
export const RTH_SECONDS = 6.5 * 3600; // 23,400
/** Last valid session second (15:59:59). */
export const RTH_LAST_SEC = RTH_SECONDS - 1;
/** The intraday volume curve has one entry per 15-minute bucket. */
export const VOLUME_BUCKET_SECONDS = 15 * 60;
export const VOLUME_BUCKETS = RTH_SECONDS / VOLUME_BUCKET_SECONDS; // 26
/** End of the opening range used by ORH and ORL: 09:30:00–09:44:59. */
export const OPENING_RANGE_SECONDS = 15 * 60;

/** Fixed display offset for ET; good enough for synthetic data (HANDOFF §7). */
export const ET_UTC_OFFSET_LABEL = 'UTC-5';

export function isRthSec(sec: number): boolean {
  return Number.isInteger(sec) && sec >= 0 && sec <= RTH_LAST_SEC;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Session second → 'hh:mm:ss' wall-clock ET. 0 → '09:30:00'. */
export function secToClock(sec: number): string {
  if (!Number.isInteger(sec)) throw new RangeError(`secToClock(${sec}): need an integer`);
  const total = RTH_OPEN_CLOCK_SEC + sec;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

/** 'hh:mm' or 'hh:mm:ss' wall-clock ET → session second. '09:30:00' → 0. */
export function clockToSec(clock: string): number {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(clock.trim());
  if (!m) throw new RangeError(`clockToSec('${clock}'): expected hh:mm or hh:mm:ss`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  const s = Number(m[3] ?? 0);
  if (h > 23 || min > 59 || s > 59) throw new RangeError(`clockToSec('${clock}'): out of range`);
  return h * 3600 + min * 60 + s - RTH_OPEN_CLOCK_SEC;
}

/** Index into the 26-entry intraday volume curve for a session second. */
export function volumeBucket(sec: number): number {
  return Math.min(VOLUME_BUCKETS - 1, Math.max(0, Math.floor(sec / VOLUME_BUCKET_SECONDS)));
}

// ---- Dates ----------------------------------------------------------------

const DAY_MS = 86_400_000;

function parseDate(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new RangeError(`Invalid date '${date}': expected YYYY-MM-DD`);
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (formatDate(ms) !== date) throw new RangeError(`Invalid date '${date}'`);
  return ms;
}

function formatDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function isWeekday(date: string): boolean {
  const dow = new Date(parseDate(date)).getUTCDay();
  return dow !== 0 && dow !== 6;
}

/** The date itself if it is a weekday, otherwise the Friday before it. */
export function sessionDayFor(date: string): string {
  let ms = parseDate(date);
  while (!isWeekday(formatDate(ms))) ms -= DAY_MS;
  return formatDate(ms);
}

/**
 * The trading dates for a session: `historyDays` weekdays before the play date,
 * then the play date (moved back to a weekday if needed). Oldest first, so
 * index i is day index `i - historyDays`. Holidays are ignored: the market is
 * synthetic.
 */
export function sessionDates(playDate: string, historyDays: number): string[] {
  if (!Number.isInteger(historyDays) || historyDays < 0) {
    throw new RangeError(`historyDays must be a non-negative integer, got ${historyDays}`);
  }
  const day0 = sessionDayFor(playDate);
  const dates = [day0];
  let ms = parseDate(day0);
  while (dates.length <= historyDays) {
    ms -= DAY_MS;
    const d = formatDate(ms);
    if (isWeekday(d)) dates.unshift(d);
  }
  return dates;
}
