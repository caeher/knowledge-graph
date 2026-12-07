import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  compareJaccardSets,
  compareJaccardTokenLists,
  createJaccardSimilarityProvider,
  JACCARD_SIMILARITY_RANGE,
} from '../src/index.js';

const tokenList = fc.uniqueArray(fc.stringMatching(/^[a-z]{1,6}$/), {
  minLength: 0,
  maxLength: 10,
});

describe('jaccard similarity', () => {
  it('define conjuntos vacíos sin NaN', () => {
    expect(compareJaccardSets(new Set(), new Set())).toBe(0);
    expect(compareJaccardSets(new Set(['a']), new Set())).toBe(0);
    expect(Number.isNaN(compareJaccardSets(new Set(), new Set(['b'])))).toBe(
      false,
    );
  });

  it('es simétrica y acota el rango en modo tokens', () => {
    fc.assert(
      fc.property(tokenList, tokenList, (left, right) => {
        const a = compareJaccardTokenLists(left, right, { mode: 'tokens' });
        const b = compareJaccardTokenLists(right, left, { mode: 'tokens' });
        expect(a).toBeCloseTo(b, 10);
        expect(a).toBeGreaterThanOrEqual(JACCARD_SIMILARITY_RANGE.min);
        expect(a).toBeLessThanOrEqual(JACCARD_SIMILARITY_RANGE.max);
        expect(Number.isNaN(a)).toBe(false);
      }),
    );
  });

  it('calcula n-gramas de palabras sobre texto', () => {
    const provider = createJaccardSimilarityProvider({
      mode: 'ngrams',
      ngramSize: 2,
    });
    const score = provider.compare(
      'graph database storage',
      'database storage engine',
    );
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThanOrEqual(1);
  });
});
