/** Stacked imbalance zones, placed on the chart's bar indexes. */
import { footprintMarks, stackedZones, type FootprintSettings } from '../analytics';
import type { ChartData } from './data';

export interface PlacedZone {
  side: 'buy' | 'sell';
  /** Lowest and highest tick of the zone. */
  low: number;
  high: number;
  /** Index of the bar that made it. */
  from: number;
  /** Index of the bar that traded through it, or null while it is open. */
  to: number | null;
  /** Made by the forming bar, so it can still disappear. */
  forming: boolean;
}

export function placeZones(data: ChartData, settings: FootprintSettings): PlacedZone[] {
  if (!settings.stackedZones) return [];
  const { bars } = data;
  const marks = bars.map((bar) => footprintMarks(bar, settings));
  const key = (bar: { day: number; startSec: number }) => `${bar.day}:${bar.startSec}`;
  const index = new Map(bars.map((bar, i) => [key(bar), i]));
  return stackedZones(bars, marks, settings).map((zone) => {
    const from = index.get(key(zone)) as number;
    return {
      side: zone.side,
      low: zone.low,
      high: zone.high,
      from,
      to: zone.end && (index.get(key(zone.end)) as number),
      forming: data.forming && from === bars.length - 1,
    };
  });
}
