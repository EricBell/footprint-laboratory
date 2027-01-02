import { describe, expect, test } from 'vitest';
import { crosshairAt } from '../../src/chart/crosshair';
import { dateTimeLabel } from '../../src/chart/scales';
import { clockToSec } from '../../src/engine';

const frame = {
  data: {
    bars: [{ day: 0, startSec: clockToSec('14:27') }],
    dates: new Map([[0, '2026-12-28']]),
    tickSize: 0.01,
  },
  // One pixel per cent: y 0 is $739.00, y 100 is $738.00.
  scale: { low: 73_800, high: 73_900, top: 0, bottom: 100 },
  plotWidth: 200,
  plotHeight: 120,
  stripHeight: 40,
  x: () => 50,
} as unknown as Parameters<typeof crosshairAt>[1];

const time = "Mon 28 Dec '26 14:27";

describe('crosshair', () => {
  test('labels a bar with its date and start time', () => {
    expect(dateTimeLabel('2026-12-28', clockToSec('14:27'))).toBe(time);
  });

  test('snaps to the bar and reads the price to the cent', () => {
    expect(crosshairAt({ x: 61, y: 31.6 }, frame, 0)).toEqual({
      x: 50,
      level: { y: 31.6, price: '738.68' },
      time,
    });
  });

  test('has no date without a bar', () => {
    expect(crosshairAt({ x: 150, y: 10 }, frame, null)).toMatchObject({ x: 150, time: null });
  });

  test('follows the pointer when the bar center is off the plot', () => {
    const cut = { ...frame, x: () => 220 };
    expect(crosshairAt({ x: 190, y: 10 }, cut, 0)?.x).toBe(190);
  });

  test('has no price over the strip', () => {
    expect(crosshairAt({ x: 60, y: 130 }, frame, 0)).toEqual({ x: 50, level: null, time });
  });

  test.each([
    ['price axis', { x: 200, y: 10 }],
    ['time axis', { x: 10, y: 160 }],
    ['off the chart', { x: -1, y: 10 }],
  ])('is not drawn over the %s', (_, pointer) => {
    expect(crosshairAt(pointer, frame, 0)).toBeNull();
  });
});
