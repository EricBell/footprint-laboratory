/** Footprint settings, layer switches and lab settings, saved in the browser. */
import { create } from 'zustand';
import {
  CELL_MODES,
  DEFAULT_EMA_PERIOD,
  DEFAULT_FOOTPRINT_SETTINGS,
  TICK_MULTIPLIERS,
  type CellMode,
  type FootprintSettings,
  type TickMultiplier,
  OPENING_RANGE_SECONDS,
} from '../analytics';
import { RTH_SECONDS } from '../engine';
import { browserStore, type KeyValueStore } from '../persistence';

export const IMBALANCE_RATIO = { min: 1.5, max: 5, step: 0.1 } as const;
export const MIN_STACKED_LEVELS = { min: 2, max: 20 } as const;

export const MARKER_LAYOUTS = ['atPrice', 'stacked', 'onePerBar'] as const;
export type MarkerLayout = (typeof MARKER_LAYOUTS)[number];

export const EMA_PERIOD = { min: 2, max: 200 } as const;

export interface IndicatorState {
  /** False once removed: no tag and no line. */
  added: boolean;
  /** The eye: a hidden indicator keeps its tag. */
  visible: boolean;
}

export interface IndicatorSettings {
  ema: IndicatorState & { period: number };
  vwap: IndicatorState;
}

export const DEFAULT_INDICATORS: Readonly<IndicatorSettings> = Object.freeze({
  ema: Object.freeze({ added: true, visible: true, period: DEFAULT_EMA_PERIOD }),
  vwap: Object.freeze({ added: true, visible: true }),
});

export interface LayerSettings {
  /** NL3 Order Flow bubbles. */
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

/** Settings of the lab itself, not of the TTG replica. */
export interface LabSettings {
  /** Where the opening range ends, in seconds from 09:30: whole minutes. */
  orbEndSec: number;
}

/** 09:31 to 16:00. */
export const ORB_END = { min: 60, max: RTH_SECONDS, step: 60 } as const;

export const DEFAULT_LAB: Readonly<LabSettings> = Object.freeze({
  orbEndSec: OPENING_RANGE_SECONDS,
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

export function cleanIndicators(value: unknown): IndicatorSettings {
  const v = isObject(value) ? value : {};
  const e = isObject(v.ema) ? v.ema : {};
  const w = isObject(v.vwap) ? v.vwap : {};
  const d = DEFAULT_INDICATORS;
  return {
    ema: {
      added: bool(e.added, d.ema.added),
      visible: bool(e.visible, d.ema.visible),
      period: Math.round(number(e.period, d.ema.period, EMA_PERIOD.min, EMA_PERIOD.max)),
    },
    vwap: { added: bool(w.added, d.vwap.added), visible: bool(w.visible, d.vwap.visible) },
  };
}

export function cleanLab(value: unknown): LabSettings {
  const v = isObject(value) ? value : {};
  const end = number(v.orbEndSec, DEFAULT_LAB.orbEndSec, ORB_END.min, ORB_END.max);
  return { orbEndSec: Math.round(end / ORB_END.step) * ORB_END.step };
}

export interface SettingsState {
  footprint: FootprintSettings;
  layers: LayerSettings;
  indicators: IndicatorSettings;
  lab: LabSettings;
  /** Reads the saved settings. */
  hydrate(): Promise<void>;
  setFootprint(patch: Partial<FootprintSettings>): void;
  setLayers(patch: Partial<LayerSettings>): void;
  setEma(patch: Partial<IndicatorSettings['ema']>): void;
  setVwap(patch: Partial<IndicatorSettings['vwap']>): void;
  setLab(patch: Partial<LabSettings>): void;
  /** Back to the Figure 6 values. Layers and indicators are left alone. */
  resetFootprint(): void;
}

export function createSettingsStore(storage: KeyValueStore) {
  /** Set once the user changes something: a late load must not undo it. */
  let changed = false;
  // Without storage the app still works, it just forgets.
  const warn = (error: unknown) => console.warn('Settings are not being saved:', error);

  return create<SettingsState>()((set, get) => {
    type Saved = Pick<SettingsState, 'footprint' | 'layers' | 'indicators' | 'lab'>;
    const change = (patch: Partial<Saved>) => {
      changed = true;
      set(patch);
      const { footprint, layers, indicators, lab } = get();
      storage.set(KEY, { footprint, layers, indicators, lab }).catch(warn);
    };
    const setIndicators = (patch: Partial<IndicatorSettings>) =>
      change({ indicators: cleanIndicators({ ...get().indicators, ...patch }) });
    return {
      footprint: { ...DEFAULT_FOOTPRINT_SETTINGS },
      layers: { ...DEFAULT_LAYERS },
      indicators: cleanIndicators(DEFAULT_INDICATORS),
      lab: { ...DEFAULT_LAB },
      async hydrate() {
        try {
          const saved = await storage.get(KEY);
          if (changed || !isObject(saved)) return;
          set({
            footprint: cleanFootprint(saved.footprint),
            layers: cleanLayers(saved.layers),
            indicators: cleanIndicators(saved.indicators),
            lab: cleanLab(saved.lab),
          });
        } catch (error) {
          warn(error);
        }
      },
      setFootprint: (patch) =>
        change({ footprint: cleanFootprint({ ...get().footprint, ...patch }) }),
      setLayers: (patch) => change({ layers: cleanLayers({ ...get().layers, ...patch }) }),
      setEma: (patch) => setIndicators({ ema: { ...get().indicators.ema, ...patch } }),
      setVwap: (patch) => setIndicators({ vwap: { ...get().indicators.vwap, ...patch } }),
      setLab: (patch) => change({ lab: cleanLab({ ...get().lab, ...patch }) }),
      resetFootprint: () => change({ footprint: { ...DEFAULT_FOOTPRINT_SETTINGS } }),
    };
  });
}

export const useSettingsStore = createSettingsStore(browserStore);
