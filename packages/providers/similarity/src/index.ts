export type { SimilarityProvider } from './similarity-provider.js';
export type {
  Bm25Options,
  JaccardSimilarityOptions,
  SimilarityCandidate,
  SimilarityScoreRange,
  SimilarityScoredCandidate,
} from './similarity-types.js';
export {
  compareCosineVectors,
  COSINE_SIMILARITY_RANGE,
} from './cosine-similarity.js';
export {
  compareJaccardSets,
  compareJaccardText,
  compareJaccardTokenLists,
  JACCARD_SIMILARITY_RANGE,
} from './jaccard-similarity.js';
export type { Bm25IndexSnapshot } from './bm25-index.js';
export { Bm25Index, rebuildBm25Index } from './bm25-index.js';
export { BM25_SIMILARITY_RANGE, compareBm25Texts } from './bm25-similarity.js';
export { tokenizeForSimilarity } from './tokenize.js';
export type { CosineSimilarityProviderOptions } from './create-cosine-similarity-provider.js';
export { createCosineSimilarityProvider } from './create-cosine-similarity-provider.js';
export type {
  JaccardSimilarityProviderOptions,
  JaccardSimilarityValue,
} from './create-jaccard-similarity-provider.js';
export { createJaccardSimilarityProvider } from './create-jaccard-similarity-provider.js';
export type {
  Bm25SimilarityProvider,
  Bm25SimilarityProviderOptions,
} from './create-bm25-similarity-provider.js';
export { createBm25SimilarityProvider } from './create-bm25-similarity-provider.js';
