/**
 * Footprint Settings (HANDOFF §9). The defaults are the values in Figure 6
 * (docs/reference/fig6-footprint-settings.png), which "Reset to Defaults" restores.
 */
import type { TickMultiplier } from './bars';

export const CELL_MODES = ['bidAsk', 'delta', 'volume', 'profile'] as const;
export type CellMode = (typeof CELL_MODES)[number];

export interface FootprintSettings {
  cellMode: CellMode;
  tickMultiplier: TickMultiplier | 'auto';
  /** Diagonal imbalance ratio, 1.5 to 5.0. */
  imbalanceRatio: number;
  /** Fewest shares an imbalanced side needs. */
  minImbalanceVol: number;
  /** Row volume that counts as a big cluster. 0 = off. */
  bigClusterVol: number;
  stackedZones: boolean;
  minStackedLevels: number;
  unfinishedAuctions: boolean;
  exhaustionPrints: boolean;
  cvdRow: boolean;
  minMaxRows: boolean;
}

export const DEFAULT_FOOTPRINT_SETTINGS: Readonly<FootprintSettings> = Object.freeze({
  cellMode: 'bidAsk',
  tickMultiplier: 2,
  imbalanceRatio: 3,
  minImbalanceVol: 0,
  bigClusterVol: 0,
  stackedZones: true,
  minStackedLevels: 3,
  unfinishedAuctions: true,
  exhaustionPrints: true,
  cvdRow: true,
  minMaxRows: true,
});
