import type {
  JaccardSimilarityOptions,
  SimilarityScoreRange,
} from './similarity-types.js';
import { tokenizeForSimilarity } from './tokenize.js';

export const JACCARD_SIMILARITY_RANGE: SimilarityScoreRange = {
  min: 0,
  max: 1,
};

function resolveJaccardSets(
  value: readonly string[],
  options: { readonly mode: 'tokens' | 'ngrams'; readonly ngramSize: number },
): ReadonlySet<string> {
  if (options.mode === 'tokens') {
    return new Set(value);
  }
  return buildWordNgramSet(value, options.ngramSize);
}

function buildWordNgramSet(
  tokens: readonly string[],
  ngramSize: number,
): ReadonlySet<string> {
  if (ngramSize <= 0 || tokens.length === 0) {
    return new Set();
  }
  if (tokens.length < ngramSize) {
    return new Set();
  }
  const grams = new Set<string>();
  for (let index = 0; index <= tokens.length - ngramSize; index += 1) {
    const slice = tokens.slice(index, index + ngramSize);
    grams.add(slice.join(' '));
  }
  return grams;
}

/**
 * Similitud de Jaccard entre dos conjuntos. Conjuntos vacíos devuelven 0 (sin NaN).
 */
export function compareJaccardSets(
  left: ReadonlySet<string>,
  right: ReadonlySet<string>,
): number {
  if (left.size === 0 && right.size === 0) {
    return 0;
  }
  if (left.size === 0 || right.size === 0) {
    return 0;
  }
  let intersection = 0;
  const smaller = left.size <= right.size ? left : right;
  const larger = left.size <= right.size ? right : left;
  for (const item of smaller) {
    if (larger.has(item)) {
      intersection += 1;
    }
  }
  const union = left.size + right.size - intersection;
  if (union === 0) {
    return 0;
  }
  return intersection / union;
}

export function compareJaccardTokenLists(
  left: readonly string[],
  right: readonly string[],
  options: JaccardSimilarityOptions = {},
): number {
  const resolved = {
    mode: options.mode ?? 'tokens',
    ngramSize: options.ngramSize ?? 2,
  };
  return compareJaccardSets(
    resolveJaccardSets(left, resolved),
    resolveJaccardSets(right, resolved),
  );
}

export function compareJaccardText(
  left: string,
  right: string,
  options: JaccardSimilarityOptions = {},
): number {
  return compareJaccardTokenLists(
    tokenizeForSimilarity(left),
    tokenizeForSimilarity(right),
    options,
  );
}
