import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  GraphModelValidationError,
  assertConfidenceInRange,
  isConfidenceInRange,
  normalizeEdgeInput,
  normalizeProvenance,
} from '../src/index.js';

describe('confidence validation', () => {
  it('accepts boundary values in [0, 1]', () => {
    expect(isConfidenceInRange(0)).toBe(true);
    expect(isConfidenceInRange(1)).toBe(true);
    expect(() => assertConfidenceInRange(0.5)).not.toThrow();
  });

  it('rejects values outside [0, 1]', () => {
    expect(isConfidenceInRange(-0.01)).toBe(false);
    expect(isConfidenceInRange(1.01)).toBe(false);
    expect(isConfidenceInRange(Number.NaN)).toBe(false);
    expect(() => assertConfidenceInRange(2)).toThrow(GraphModelValidationError);
  });

  it('rejects invalid edge confidence on normalization', () => {
    expect(() =>
      normalizeEdgeInput({
        id: 'e1',
        source: 'a',
        target: 'b',
        type: 'related',
        confidence: 1.2,
      }),
    ).toThrow(GraphModelValidationError);
  });

  it('rejects invalid provenance confidence on normalization', () => {
    expect(() =>
      normalizeProvenance({
        origin: 'inferred',
        confidence: -1,
      }),
    ).toThrow(GraphModelValidationError);
  });

  it('never accepts out-of-range finite values', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.double({ min: -1e6, max: -1e-6, noNaN: true }),
          fc.double({ min: 1 + 1e-6, max: 1e6, noNaN: true }),
        ),
        (value) => {
          expect(isConfidenceInRange(value)).toBe(false);
        },
      ),
    );
  });
});
