import type { SimilarityCandidate } from './similarity-types.js';
import type { SimilarityProvider } from './similarity-provider.js';
import {
  compareCosineVectors,
  COSINE_SIMILARITY_RANGE,
} from './cosine-similarity.js';

export interface CosineSimilarityProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
}

export function createCosineSimilarityProvider(
  options: CosineSimilarityProviderOptions = {},
): SimilarityProvider<readonly number[]> {
  const name = options.name ?? 'cosine-similarity';
  const version = options.version ?? '1.0.0';

  return {
    name,
    version,
    kind: 'similarity',
    execution: 'local',
    capabilities: [],
    scoreRange: COSINE_SIMILARITY_RANGE,

    compare(left, right) {
      return compareCosineVectors(left, right);
    },

    scoreCandidates(
      query: readonly number[],
      candidates: readonly SimilarityCandidate<readonly number[]>[],
    ) {
      return candidates.map((candidate) => ({
        id: candidate.id,
        score: compareCosineVectors(query, candidate.value),
      }));
    },
  };
}
