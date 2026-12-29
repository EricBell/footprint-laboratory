import { describe, expect, it } from 'vitest';
import * as engine from '../src/engine';

describe('scaffold', () => {
  it('imports the engine barrel', () => {
    expect(engine).toBeTypeOf('object');
  });
});
