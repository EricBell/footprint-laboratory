/**
 * Symbol registry (HANDOFF §12). Every `symbols/*.json` is picked up
 * automatically, validated, and exposed by ticker. A bad file fails when the
 * first session is loaded, with a message naming the file and the fields at
 * fault, which the app shows.
 *
 * No other module may branch on a symbol name: anything symbol-specific
 * belongs in its JSON file.
 */
import { parseSymbolConfig, type SymbolConfig } from './schema';

export { parseSymbolConfig, SymbolConfigSchema, TICK_MULTIPLIERS, zoneSettings } from './schema';
export type { SymbolConfig } from './schema';

const files = import.meta.glob<unknown>('./*.json', { eager: true, import: 'default' });

function buildRegistry(): ReadonlyMap<string, SymbolConfig> {
  const map = new Map<string, SymbolConfig>();
  for (const [path, raw] of Object.entries(files)) {
    const file = path.replace(/^\.\//, 'symbols/');
    const config = parseSymbolConfig(raw, file);
    const expected = file
      .replace(/^symbols\//, '')
      .replace(/\.json$/, '')
      .toUpperCase();
    if (config.symbol !== expected) {
      throw new Error(
        `Invalid symbol settings in ${file}:\n  - symbol: "${config.symbol}" does not match the file name (expected "${expected}")`,
      );
    }
    map.set(config.symbol, config);
  }
  return map;
}

let built: ReadonlyMap<string, SymbolConfig> | null = null;
const registry = () => (built ??= buildRegistry());

/** All configured tickers, sorted. */
export function listSymbols(): string[] {
  return [...registry().keys()].sort();
}

/** The validated settings for a ticker. Throws if it isn't configured. */
export function getSymbolConfig(symbol: string): SymbolConfig {
  const config = registry().get(symbol.toUpperCase());
  if (!config) {
    throw new Error(
      `Unknown symbol "${symbol}". Configured: ${listSymbols().join(', ') || 'none'}`,
    );
  }
  return config;
}
