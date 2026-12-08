import { cosineSimilarity } from '@caeher/knowledge-graph-contracts';

import type { SimilarityScoreRange } from './similarity-types.js';

export const COSINE_SIMILARITY_RANGE: SimilarityScoreRange = {
  min: -1,
  max: 1,
};

export function compareCosineVectors(
  left: readonly number[],
  right: readonly number[],
): number {
  if (left.length !== right.length) {
    throw new RangeError(
      `Cosine vectors must share dimensions (left=${left.length}, right=${right.length}).`,
    );
  }
  if (left.length === 0) {
    return 0;
  }
  return cosineSimilarity(left, right);
}
