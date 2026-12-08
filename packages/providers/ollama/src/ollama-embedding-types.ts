import type { EmbeddingVectorSpace } from '@caeher/knowledge-graph-contracts';

import type { PrepareEmbeddingTextOptions } from './embedding-text.js';
import type { FetchLike } from './ollama-http.js';

export interface OllamaEmbeddingOptions extends PrepareEmbeddingTextOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly baseUrl?: string | undefined;
  readonly embeddingVectorSpace: EmbeddingVectorSpace;
  readonly defaultModel?: string | undefined;
  readonly maxBatchSize?: number | undefined;
  readonly fetch?: FetchLike | undefined;
  readonly verifyModelAvailability?: boolean | undefined;
}

export interface OllamaEmbedRequest {
  readonly model: string;
  readonly input: readonly string[];
}

export interface OllamaEmbedResponse {
  readonly model?: string | undefined;
  readonly embeddings?: readonly (readonly number[])[] | undefined;
}
