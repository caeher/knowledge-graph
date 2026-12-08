import type {
  EmbeddingVectorSpace,
  SecretRef,
} from '@caeher/knowledge-graph-contracts';

import type { FetchLike } from './openai-http.js';
import type { PrepareEmbeddingTextOptions } from './embedding-text.js';

export interface OpenAiCompatibleEmbeddingOptions extends PrepareEmbeddingTextOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly apiKey: SecretRef;
  readonly baseUrl?: string | undefined;
  readonly embeddingVectorSpace: EmbeddingVectorSpace;
  readonly defaultModel?: string | undefined;
  readonly maxBatchSize?: number | undefined;
  readonly fetch?: FetchLike | undefined;
  readonly organization?: string | undefined;
  readonly project?: string | undefined;
  /**
   * Dimensión enviada a la API. Si se omite, solo se envía a los modelos
   * text-embedding-3; indíquela para otros que la admitan.
   * Debe coincidir con {@link OpenAiCompatibleEmbeddingOptions.embeddingVectorSpace.dimensions}.
   */
  readonly requestDimensions?: number | undefined;
}

export interface OpenAiEmbeddingsRequest {
  readonly model: string;
  readonly input: readonly string[];
  readonly dimensions?: number | undefined;
  readonly encoding_format?: 'float' | undefined;
}

export interface OpenAiEmbeddingDataRow {
  readonly index?: number | undefined;
  readonly embedding?: readonly number[] | undefined;
}

export interface OpenAiEmbeddingsResponse {
  readonly model?: string | undefined;
  readonly data?: readonly OpenAiEmbeddingDataRow[] | undefined;
}
