/** When there is room for numbers, and how much. CSS pixels. */
import type { FootprintSettings } from '../analytics';

/** Narrowest bar slot that fits `bid | ask` cells. */
export const MIN_CELL_BAR_WIDTH = 76;
/** Shortest row that fits a readable number. */
export const MIN_CELL_ROW_HEIGHT = 9;
/** Narrowest bar slot that fits a strip value such as `-986.1K`. */
export const MIN_STRIP_BAR_WIDTH = 50;
export const STRIP_ROW_HEIGHT = 13;
const STRIP_PADDING = 6;

export function cellsReadable(barWidth: number, rowHeight: number): boolean {
  return barWidth >= MIN_CELL_BAR_WIDTH && rowHeight >= MIN_CELL_ROW_HEIGHT;
}

export type StripRow = 'Vol' | 'Δ' | 'Δ%' | 'CVD' | 'Max' | 'Min';

export function stripRows(settings: FootprintSettings): StripRow[] {
  return [
    'Vol',
    'Δ',
    'Δ%',
    ...(settings.cvdRow ? (['CVD'] as const) : []),
    ...(settings.minMaxRows ? (['Max', 'Min'] as const) : []),
  ];
}

/** 0 when the bars are too narrow for the strip. */
export function stripHeight(barWidth: number, settings: FootprintSettings): number {
  if (barWidth < MIN_STRIP_BAR_WIDTH) return 0;
  return stripRows(settings).length * STRIP_ROW_HEIGHT + STRIP_PADDING;
}
