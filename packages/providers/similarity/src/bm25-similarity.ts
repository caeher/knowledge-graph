import type { Bm25Index } from './bm25-index.js';
import type { SimilarityScoreRange } from './similarity-types.js';

export const BM25_SIMILARITY_RANGE: SimilarityScoreRange = {
  min: 0,
  max: Number.POSITIVE_INFINITY,
};

export function compareBm25Texts(
  index: Bm25Index,
  query: string,
  documentText: string,
): number {
  if (query.trim().length === 0 || documentText.trim().length === 0) {
    return 0;
  }
  return index.scoreTexts(query, documentText);
}
