import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_FOOTPRINT_SETTINGS } from '../../src/analytics';
import type { KeyValueStore } from '../../src/persistence';
import { DEFAULT_LAYERS, createSettingsStore } from '../../src/state/settings';

function memory() {
  const data = new Map<string, unknown>();
  const storage: KeyValueStore = {
    get: async (key) => data.get(key),
    set: async (key, value) => void data.set(key, structuredClone(value)),
  };
  return { data, storage };
}

describe('settings store', () => {
  it('starts with the Figure 6 values', () => {
    const { footprint, layers } = createSettingsStore(memory().storage).getState();
    expect(footprint).toEqual(DEFAULT_FOOTPRINT_SETTINGS);
    expect(layers).toEqual(DEFAULT_LAYERS);
  });

  it('keeps changes across a reload', async () => {
    const { storage } = memory();
    const first = createSettingsStore(storage);
    first.getState().setFootprint({ tickMultiplier: 4, imbalanceRatio: 2.5, cvdRow: false });
    first.getState().setLayers({ strip: false, markerLayout: 'stacked' });
    const second = createSettingsStore(storage);
    await second.getState().hydrate();
    expect(second.getState().footprint).toEqual(first.getState().footprint);
    expect(second.getState().layers).toEqual(first.getState().layers);
  });

  it('resets the footprint settings but not the layers', () => {
    const store = createSettingsStore(memory().storage);
    store.getState().setFootprint({ minImbalanceVol: 500, stackedZones: false });
    store.getState().setLayers({ strip: false });
    store.getState().resetFootprint();
    expect(store.getState().footprint).toEqual(DEFAULT_FOOTPRINT_SETTINGS);
    expect(store.getState().layers.strip).toBe(false);
  });

  it('keeps the indicator choices, which Reset leaves alone', async () => {
    const { storage } = memory();
    const first = createSettingsStore(storage);
    first.getState().setEma({ period: 500, visible: false });
    first.getState().setVwap({ added: false });
    first.getState().resetFootprint();
    const second = createSettingsStore(storage);
    await second.getState().hydrate();
    expect(second.getState().indicators).toEqual({
      ema: { added: true, visible: false, period: 200 },
      vwap: { added: false, visible: true },
    });
  });

  it('keeps values in range', () => {
    const store = createSettingsStore(memory().storage);
    store.getState().setFootprint({ imbalanceRatio: 9, minImbalanceVol: -5 });
    expect(store.getState().footprint).toMatchObject({ imbalanceRatio: 5, minImbalanceVol: 0 });
    store.getState().setFootprint({ imbalanceRatio: 2.74 });
    expect(store.getState().footprint.imbalanceRatio).toBe(2.7);
  });

  it('replaces damaged saved values with the defaults', async () => {
    const { data, storage } = memory();
    data.set('settings', {
      footprint: { tickMultiplier: 3, imbalanceRatio: 'x', cvdRow: false },
      layers: { markerLayout: 'sideways' },
    });
    const store = createSettingsStore(storage);
    await store.getState().hydrate();
    expect(store.getState().footprint).toEqual({ ...DEFAULT_FOOTPRINT_SETTINGS, cvdRow: false });
    expect(store.getState().layers).toEqual(DEFAULT_LAYERS);
  });

  it('does not let a late load undo a change', async () => {
    const { data, storage } = memory();
    data.set('settings', { footprint: { tickMultiplier: 10 } });
    const store = createSettingsStore(storage);
    const loading = store.getState().hydrate();
    store.getState().setFootprint({ tickMultiplier: 1 });
    await loading;
    expect(store.getState().footprint.tickMultiplier).toBe(1);
  });

  it('still works when storage fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fail = () => Promise.reject(new Error('no storage'));
    const store = createSettingsStore({ get: fail, set: fail });
    await store.getState().hydrate();
    store.getState().setFootprint({ tickMultiplier: 5 });
    expect(store.getState().footprint.tickMultiplier).toBe(5);
    await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(2));
    warn.mockRestore();
  });

  it('keeps the ORB end time, within 09:31 and 16:00', async () => {
    const { storage } = memory();
    const first = createSettingsStore(storage);
    expect(first.getState().lab.orbEndSec).toBe(15 * 60);
    first.getState().setLab({ orbEndSec: 0 });
    expect(first.getState().lab.orbEndSec).toBe(60);
    first.getState().setLab({ orbEndSec: 99_999 });
    expect(first.getState().lab.orbEndSec).toBe(23_400);
    first.getState().setLab({ orbEndSec: 30 * 60 });
    const second = createSettingsStore(storage);
    await second.getState().hydrate();
    expect(second.getState().lab.orbEndSec).toBe(30 * 60);
  });
});
