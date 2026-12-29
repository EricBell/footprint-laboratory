import { describe, expect, it } from 'vitest';
import {
  RTH_LAST_SEC,
  RTH_SECONDS,
  VOLUME_BUCKETS,
  clockToSec,
  isRthSec,
  isWeekday,
  secToClock,
  sessionDates,
  sessionDayFor,
  volumeBucket,
} from '../../src/engine';

describe('RTH constants', () => {
  it('cover 09:30–16:00', () => {
    expect(RTH_SECONDS).toBe(23_400);
    expect(VOLUME_BUCKETS).toBe(26);
    expect(isRthSec(0)).toBe(true);
    expect(isRthSec(RTH_LAST_SEC)).toBe(true);
    expect(isRthSec(RTH_SECONDS)).toBe(false);
    expect(isRthSec(-1)).toBe(false);
  });
});

describe('sec ⇄ clock', () => {
  it('converts known times', () => {
    expect(secToClock(0)).toBe('09:30:00');
    expect(secToClock(RTH_LAST_SEC)).toBe('15:59:59');
    expect(secToClock(4 * 3600 + 59 * 60 + 13)).toBe('14:29:13');
    expect(clockToSec('09:30:00')).toBe(0);
    expect(clockToSec('09:45')).toBe(900);
    expect(clockToSec('16:00:00')).toBe(RTH_SECONDS);
  });

  it('round-trips every session second', () => {
    for (let s = 0; s < RTH_SECONDS; s++) expect(clockToSec(secToClock(s))).toBe(s);
  });

  it('rejects malformed clocks', () => {
    expect(() => clockToSec('9.30')).toThrow(RangeError);
    expect(() => clockToSec('09:61')).toThrow(RangeError);
    expect(() => secToClock(1.5)).toThrow(RangeError);
  });
});

describe('volumeBucket', () => {
  it('maps each 15 minutes to one curve entry', () => {
    expect(volumeBucket(0)).toBe(0);
    expect(volumeBucket(899)).toBe(0);
    expect(volumeBucket(900)).toBe(1);
    expect(volumeBucket(RTH_LAST_SEC)).toBe(25);
  });
});

describe('dates', () => {
  it('knows weekdays', () => {
    expect(isWeekday('2026-12-29')).toBe(true); // Tuesday
    expect(isWeekday('2027-01-02')).toBe(false); // Saturday
  });

  it('moves a weekend play date back to Friday', () => {
    expect(sessionDayFor('2027-01-02')).toBe('2027-01-01');
    expect(sessionDayFor('2027-01-03')).toBe('2027-01-01');
    expect(sessionDayFor('2026-12-29')).toBe('2026-12-29');
  });

  it('counts history weekdays back, oldest first, skipping weekends', () => {
    expect(sessionDates('2026-12-29', 5)).toEqual([
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-28',
      '2026-12-29',
    ]);
    expect(sessionDates('2027-01-03', 2)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });

  it('rejects invalid dates', () => {
    expect(() => sessionDates('2026-02-30', 5)).toThrow(RangeError);
    expect(() => sessionDates('29/12/2026', 5)).toThrow(RangeError);
    expect(() => sessionDates('2026-12-29', -1)).toThrow(RangeError);
  });
});
