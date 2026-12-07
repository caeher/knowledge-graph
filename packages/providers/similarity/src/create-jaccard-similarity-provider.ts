import type { JaccardSimilarityOptions } from './similarity-types.js';
import type { SimilarityCandidate } from './similarity-types.js';
import type { SimilarityProvider } from './similarity-provider.js';
import {
  compareJaccardText,
  compareJaccardTokenLists,
  JACCARD_SIMILARITY_RANGE,
} from './jaccard-similarity.js';
import { tokenizeForSimilarity } from './tokenize.js';

export type JaccardSimilarityValue = readonly string[] | string;

export interface JaccardSimilarityProviderOptions extends JaccardSimilarityOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
}

function toTokenList(value: JaccardSimilarityValue): readonly string[] {
  if (typeof value === 'string') {
    return tokenizeForSimilarity(value);
  }
  return value;
}

export function createJaccardSimilarityProvider(
  options: JaccardSimilarityProviderOptions = {},
): SimilarityProvider<JaccardSimilarityValue> {
  const name = options.name ?? 'jaccard-similarity';
  const version = options.version ?? '1.0.0';
  const jaccardOptions: JaccardSimilarityOptions = {
    ...(options.mode !== undefined ? { mode: options.mode } : {}),
    ...(options.ngramSize !== undefined
      ? { ngramSize: options.ngramSize }
      : {}),
  };

  return {
    name,
    version,
    kind: 'similarity',
    execution: 'local',
    capabilities: [],
    scoreRange: JACCARD_SIMILARITY_RANGE,

    compare(left, right) {
      if (typeof left === 'string' && typeof right === 'string') {
        return compareJaccardText(left, right, jaccardOptions);
      }
      return compareJaccardTokenLists(
        toTokenList(left),
        toTokenList(right),
        jaccardOptions,
      );
    },

    scoreCandidates(
      query: JaccardSimilarityValue,
      candidates: readonly SimilarityCandidate<JaccardSimilarityValue>[],
    ) {
      return candidates.map((candidate) => {
        const score =
          typeof query === 'string' && typeof candidate.value === 'string'
            ? compareJaccardText(query, candidate.value, jaccardOptions)
            : compareJaccardTokenLists(
                toTokenList(query),
                toTokenList(candidate.value),
                jaccardOptions,
              );
        return { id: candidate.id, score };
      });
    },
  };
}
