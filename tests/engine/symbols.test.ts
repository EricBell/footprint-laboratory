import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getSymbolConfig, listSymbols, parseSymbolConfig, toTicks } from '../../src/engine';
import badFixture from '../fixtures/symbols/bad-symbol.json';

const SYMBOLS_DIR = join(import.meta.dirname, '../../src/engine/symbols');
const jsonFiles = readdirSync(SYMBOLS_DIR).filter((f) => f.endsWith('.json'));
const readJson = (file: string): unknown =>
  JSON.parse(readFileSync(join(SYMBOLS_DIR, file), 'utf8'));

describe('every symbols/*.json', () => {
  it('there is at least one', () => {
    expect(jsonFiles).toContain('spy.json');
  });

  it.each(jsonFiles)('%s validates and matches its file name', (file) => {
    const config = parseSymbolConfig(readJson(file), file);
    expect(config.symbol).toBe(file.replace(/\.json$/, '').toUpperCase());
  });

  it('the registry loads every file', () => {
    expect(listSymbols()).toEqual(
      jsonFiles.map((f) => f.replace(/\.json$/, '').toUpperCase()).sort(),
    );
  });
});

describe('SPY', () => {
  it('has the §12 values', () => {
    const spy = getSymbolConfig('SPY');
    expect(spy.tickSize).toBe(0.01);
    expect(toTicks(spy.startPrice, spy.tickSize)).toBe(73850);
    expect(spy.intradayVolumeCurve).toHaveLength(26);
    expect(spy.institutional.clipSizes).toEqual([500, 600]);
    expect(spy.iceberg.totalPctAdv).toEqual([0.1, 0.5]);
    expect(spy.defaultTickMultiplier).toBe(2);
  });

  it('is found case-insensitively; unknown symbols fail clearly', () => {
    expect(getSymbolConfig('spy').symbol).toBe('SPY');
    expect(() => getSymbolConfig('TSLA')).toThrow(/Unknown symbol "TSLA". Configured: SPY/);
  });
});

describe('a broken settings file', () => {
  const message = (() => {
    try {
      parseSymbolConfig(badFixture, 'bad-symbol.json');
    } catch (e) {
      return (e as Error).message;
    }
    throw new Error('expected parseSymbolConfig to throw');
  })();

  it('names the file', () => {
    expect(message).toMatch(/^Invalid symbol settings in bad-symbol\.json:/);
  });

  it('lists every problem, one per line, by field', () => {
    expect(message).toContain('  - name: Invalid input: expected string, received undefined');
    expect(message).toContain('  - tickSize: Invalid input: expected number, received string');
    expect(message).toContain(
      '  - intradayVolumeCurve: Too small: expected array to have exactly 26 items',
    );
    expect(message).toContain('  - printSize: need min <= mode <= max');
    expect(message).toContain(
      '  - institutional.ordersPerCluster: first value must be <= second value',
    );
    expect(message).toContain('  - defaultTickMultiplier: must be one of 1, 2, 4, 5, 10, 20');
    expect(message).toContain('Unrecognized key: "tickSzie"');
  });

  it('rejects a start price off the tick grid', () => {
    const spy = readJson('spy.json') as Record<string, unknown>;
    expect(() => parseSymbolConfig({ ...spy, startPrice: 738.505 }, 'spy.json')).toThrow(
      '  - startPrice: startPrice must be a whole number of ticks',
    );
  });
});
