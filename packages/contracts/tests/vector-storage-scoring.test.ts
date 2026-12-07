import { describe, expect, it } from 'vitest';

import {
  cosineSimilarity,
  vectorSimilarityScore,
} from '../src/vector-storage/vector-storage-scoring.js';

describe('vectorSimilarityScore', () => {
  it('normaliza euclidiana para que mayor score sea más similar', () => {
    const query = [1, 0];
    const close = [0.9, 0.1];
    const far = [0, 1];
    const closeScore = vectorSimilarityScore('euclidean', query, close);
    const farScore = vectorSimilarityScore('euclidean', query, far);
    expect(closeScore).toBeGreaterThan(farScore);
  });

  it('mantiene coseno en [-1, 1]', () => {
    const same = cosineSimilarity([1, 0], [1, 0]);
    const opposite = cosineSimilarity([1, 0], [-1, 0]);
    expect(same).toBeCloseTo(1);
    expect(opposite).toBeCloseTo(-1);
    expect(vectorSimilarityScore('cosine', [1, 0], [1, 0])).toBeCloseTo(1);
  });
});
