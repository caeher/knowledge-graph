import type {
  EmbeddingProvider,
  ProcessingContext,
  Provider,
} from '@caeher/knowledge-graph-contracts';

import type {
  ChunkDocumentInput,
  ChunkDocumentOptions,
  ChunkDocumentResult,
} from './chunking-types.js';
import type { SemanticChunkingOptions } from './semantic-chunk-types.js';
import type { TokenCounter } from './token-counter.js';

export interface ChunkingProviderOptions {
  readonly maxTokens?: number | undefined;
  readonly overlapTokens?: number | undefined;
  readonly strategy?: ChunkDocumentOptions['strategy'];
  readonly tokenCounter?: TokenCounter | undefined;
  readonly embeddingProvider?: EmbeddingProvider | undefined;
  readonly semantic?: SemanticChunkingOptions | undefined;
}

export interface ChunkingProvider extends Provider<'chunking'> {
  chunk(
    input: ChunkDocumentInput,
    ctx: ProcessingContext,
    options?: ChunkDocumentOptions | undefined,
  ): Promise<ChunkDocumentResult>;
}
