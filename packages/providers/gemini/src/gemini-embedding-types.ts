import type {
  EmbeddingVectorSpace,
  SecretRef,
} from '@caeher/knowledge-graph-contracts';

import type { PrepareEmbeddingTextOptions } from './embedding-text.js';
import type { FetchLike } from './gemini-http.js';

export type GeminiEmbeddingTaskType =
  | 'RETRIEVAL_DOCUMENT'
  | 'RETRIEVAL_QUERY'
  | 'SEMANTIC_SIMILARITY'
  | 'CLASSIFICATION'
  | 'CLUSTERING';

export interface GeminiEmbeddingOptions extends PrepareEmbeddingTextOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly apiKey: SecretRef;
  readonly baseUrl?: string | undefined;
  readonly embeddingVectorSpace: EmbeddingVectorSpace;
  readonly defaultModel?: string | undefined;
  readonly maxBatchSize?: number | undefined;
  readonly fetch?: FetchLike | undefined;
  readonly documentTaskType?: GeminiEmbeddingTaskType | undefined;
  readonly queryTaskType?: GeminiEmbeddingTaskType | undefined;
  /**
   * Dimensión de salida cuando el modelo admite reducción (p. ej. gemini-embedding-001).
   */
  readonly outputDimensionality?: number | undefined;
}

export interface GeminiBatchEmbedRequest {
  readonly requests: readonly {
    readonly model?: string | undefined;
    readonly content: { readonly parts: readonly { readonly text: string }[] };
    readonly taskType?: GeminiEmbeddingTaskType | undefined;
    readonly outputDimensionality?: number | undefined;
  }[];
}

export interface GeminiBatchEmbedResponse {
  readonly embeddings?:
    | readonly {
        readonly values?: readonly number[] | undefined;
      }[]
    | undefined;
}
