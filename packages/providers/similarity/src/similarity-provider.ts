import type { Provider } from '@caeher/knowledge-graph-contracts';

import type {
  SimilarityCandidate,
  SimilarityScoreRange,
  SimilarityScoredCandidate,
} from './similarity-types.js';

/**
 * Contrato común para comparar pares y puntuar candidatos con un rango declarado.
 */
export interface SimilarityProvider<T> extends Provider<'similarity'> {
  readonly scoreRange: SimilarityScoreRange;
  compare(left: T, right: T): number;
  scoreCandidates(
    query: T,
    candidates: readonly SimilarityCandidate<T>[],
  ): readonly SimilarityScoredCandidate[];
}
