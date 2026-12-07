import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  compareCosineVectors,
  createCosineSimilarityProvider,
  COSINE_SIMILARITY_RANGE,
} from '../src/index.js';

const sameLengthVectors = fc.integer({ min: 1, max: 12 }).chain((dimension) =>
  fc.tuple(
    fc.array(fc.float({ min: -8, max: 8, noNaN: true }), {
      minLength: dimension,
      maxLength: dimension,
    }),
    fc.array(fc.float({ min: -8, max: 8, noNaN: true }), {
      minLength: dimension,
      maxLength: dimension,
    }),
  ),
);

describe('cosine similarity', () => {
  it('trata el vector cero sin NaN', () => {
    expect(compareCosineVectors([0, 0, 0], [1, 2, 3])).toBe(0);
    expect(compareCosineVectors([], [])).toBe(0);
    expect(Number.isNaN(compareCosineVectors([0], [0]))).toBe(false);
  });

  it('es simétrica y acota el rango declarado', () => {
    fc.assert(
      fc.property(sameLengthVectors, ([left, right]) => {
        const a = compareCosineVectors(left, right);
        const b = compareCosineVectors(right, left);
        expect(a).toBeCloseTo(b, 10);
        expect(a).toBeGreaterThanOrEqual(COSINE_SIMILARITY_RANGE.min);
        expect(a).toBeLessThanOrEqual(COSINE_SIMILARITY_RANGE.max);
        expect(Number.isNaN(a)).toBe(false);
      }),
    );
  });

  it('puntúa candidatos con el mismo contrato', () => {
    const provider = createCosineSimilarityProvider();
    const query = [1, 0];
    const scored = provider.scoreCandidates(query, [
      { id: 'a', value: [1, 0] },
      { id: 'b', value: [0, 1] },
    ]);
    expect(scored[0]!.score).toBeCloseTo(1);
    expect(scored[1]!.score).toBeCloseTo(0);
    expect(provider.scoreRange).toEqual(COSINE_SIMILARITY_RANGE);
  });
});
