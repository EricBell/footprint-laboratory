/** Footprint settings and layer switches, saved in the browser. */
import { create } from 'zustand';
import {
  CELL_MODES,
  DEFAULT_FOOTPRINT_SETTINGS,
  TICK_MULTIPLIERS,
  type CellMode,
  type FootprintSettings,
  type TickMultiplier,
} from '../analytics';
import { browserStore, type KeyValueStore } from '../persistence';

export const IMBALANCE_RATIO = { min: 1.5, max: 5, step: 0.1 } as const;
export const MIN_STACKED_LEVELS = { min: 2, max: 20 } as const;

export const MARKER_LAYOUTS = ['atPrice', 'stacked', 'onePerBar'] as const;
export type MarkerLayout = (typeof MARKER_LAYOUTS)[number];

export interface LayerSettings {
  /** NL3 Order Flow bubbles (drawn from chunk 18). */
  orderFlow: boolean;
  markerLayout: MarkerLayout;
  /** The Vol / Delta strip under the chart. */
  strip: boolean;
}

export const DEFAULT_LAYERS: Readonly<LayerSettings> = Object.freeze({
  orderFlow: true,
  markerLayout: 'atPrice',
  strip: true,
});

const KEY = 'settings';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const number = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const shares = (v: unknown, fallback: number) =>
  Math.round(number(v, fallback, 0, Number.MAX_SAFE_INTEGER));

/** Anything (an old or damaged record) → valid settings, field by field. */
export function cleanFootprint(value: unknown): FootprintSettings {
  const v = isObject(value) ? value : {};
  const d = DEFAULT_FOOTPRINT_SETTINGS;
  const ratio = number(
    v.imbalanceRatio,
    d.imbalanceRatio,
    IMBALANCE_RATIO.min,
    IMBALANCE_RATIO.max,
  );
  return {
    cellMode: CELL_MODES.includes(v.cellMode as CellMode) ? (v.cellMode as CellMode) : d.cellMode,
    tickMultiplier:
      v.tickMultiplier === 'auto' || TICK_MULTIPLIERS.includes(v.tickMultiplier as TickMultiplier)
        ? (v.tickMultiplier as TickMultiplier | 'auto')
        : d.tickMultiplier,
    imbalanceRatio: Math.round(ratio * 10) / 10,
    minImbalanceVol: shares(v.minImbalanceVol, d.minImbalanceVol),
    bigClusterVol: shares(v.bigClusterVol, d.bigClusterVol),
    stackedZones: bool(v.stackedZones, d.stackedZones),
    minStackedLevels: Math.round(
      number(
        v.minStackedLevels,
        d.minStackedLevels,
        MIN_STACKED_LEVELS.min,
        MIN_STACKED_LEVELS.max,
      ),
    ),
    unfinishedAuctions: bool(v.unfinishedAuctions, d.unfinishedAuctions),
    exhaustionPrints: bool(v.exhaustionPrints, d.exhaustionPrints),
    cvdRow: bool(v.cvdRow, d.cvdRow),
    minMaxRows: bool(v.minMaxRows, d.minMaxRows),
  };
}

export function cleanLayers(value: unknown): LayerSettings {
  const v = isObject(value) ? value : {};
  return {
    orderFlow: bool(v.orderFlow, DEFAULT_LAYERS.orderFlow),
    markerLayout: MARKER_LAYOUTS.includes(v.markerLayout as MarkerLayout)
      ? (v.markerLayout as MarkerLayout)
      : DEFAULT_LAYERS.markerLayout,
    strip: bool(v.strip, DEFAULT_LAYERS.strip),
  };
}

export interface SettingsState {
  footprint: FootprintSettings;
  layers: LayerSettings;
  /** Reads the saved settings. */
  hydrate(): Promise<void>;
  setFootprint(patch: Partial<FootprintSettings>): void;
  setLayers(patch: Partial<LayerSettings>): void;
  /** Back to the Figure 6 values. Layers are left alone. */
  resetFootprint(): void;
}

export function createSettingsStore(storage: KeyValueStore) {
  /** Set once the user changes something: a late load must not undo it. */
  let changed = false;
  // Without storage the app still works, it just forgets.
  const warn = (error: unknown) => console.warn('Settings are not being saved:', error);

  return create<SettingsState>()((set, get) => {
    const change = (patch: Partial<Pick<SettingsState, 'footprint' | 'layers'>>) => {
      changed = true;
      set(patch);
      const { footprint, layers } = get();
      storage.set(KEY, { footprint, layers }).catch(warn);
    };
    return {
      footprint: { ...DEFAULT_FOOTPRINT_SETTINGS },
      layers: { ...DEFAULT_LAYERS },
      async hydrate() {
        try {
          const saved = await storage.get(KEY);
          if (changed || !isObject(saved)) return;
          set({ footprint: cleanFootprint(saved.footprint), layers: cleanLayers(saved.layers) });
        } catch (error) {
          warn(error);
        }
      },
      setFootprint: (patch) =>
        change({ footprint: cleanFootprint({ ...get().footprint, ...patch }) }),
      setLayers: (patch) => change({ layers: cleanLayers({ ...get().layers, ...patch }) }),
      resetFootprint: () => change({ footprint: { ...DEFAULT_FOOTPRINT_SETTINGS } }),
    };
  });
}

export const useSettingsStore = createSettingsStore(browserStore);
