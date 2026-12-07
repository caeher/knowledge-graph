import { Bm25Index } from './bm25-index.js';
import type { Bm25Options } from './similarity-types.js';
import type { SimilarityCandidate } from './similarity-types.js';
import type { SimilarityProvider } from './similarity-provider.js';
import { BM25_SIMILARITY_RANGE, compareBm25Texts } from './bm25-similarity.js';

export interface Bm25SimilarityProviderOptions extends Bm25Options {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly index?: Bm25Index | undefined;
}

export interface Bm25SimilarityProvider extends SimilarityProvider<string> {
  readonly index: Bm25Index;
  addDocument(documentId: string, text: string): void;
  updateDocument(documentId: string, text: string): void;
  removeDocument(documentId: string): boolean;
  scoreIndexedDocument(query: string, documentId: string): number;
}

export function createBm25SimilarityProvider(
  options: Bm25SimilarityProviderOptions = {},
): Bm25SimilarityProvider {
  const name = options.name ?? 'bm25-similarity';
  const version = options.version ?? '1.0.0';
  const index =
    options.index ??
    new Bm25Index({
      ...(options.k1 !== undefined ? { k1: options.k1 } : {}),
      ...(options.b !== undefined ? { b: options.b } : {}),
    });

  return {
    name,
    version,
    kind: 'similarity',
    execution: 'local',
    capabilities: [],
    scoreRange: BM25_SIMILARITY_RANGE,
    index,

    compare(query, documentText) {
      return compareBm25Texts(index, query, documentText);
    },

    scoreCandidates(
      query: string,
      candidates: readonly SimilarityCandidate<string>[],
    ) {
      return candidates.map((candidate) => ({
        id: candidate.id,
        score: compareBm25Texts(index, query, candidate.value),
      }));
    },

    addDocument(documentId: string, text: string) {
      index.addDocument(documentId, text);
    },

    updateDocument(documentId: string, text: string) {
      index.updateDocument(documentId, text);
    },

    removeDocument(documentId: string) {
      return index.removeDocument(documentId);
    },

    scoreIndexedDocument(query: string, documentId: string) {
      return index.scoreDocument(query, documentId);
    },
  };
}
