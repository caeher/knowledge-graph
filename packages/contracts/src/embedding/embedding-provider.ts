import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';
import type { EmbeddingVectorSpace } from '../embedding-vector-space.js';
import type {
  EmbeddingEmbedInput,
  EmbeddingEmbedOptions,
  EmbeddingEmbedResult,
} from './embedding-types.js';

/**
 * Contrato portable para generar embeddings sin acoplar OpenAI, Ollama u otros SDK.
 */
export interface EmbeddingProvider extends Provider<'embedding'> {
  readonly embeddingVectorSpace: EmbeddingVectorSpace;
  readonly defaultModel?: string | undefined;
  readonly maxBatchSize?: number | undefined;

  embed(
    input: EmbeddingEmbedInput,
    ctx: ProcessingContext,
    options?: EmbeddingEmbedOptions | undefined,
  ): Promise<EmbeddingEmbedResult>;
}
