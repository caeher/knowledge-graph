import type { ProcessingContext, Provider } from '@knowledge-graph/contracts';

import type {
  ChunkDocumentInput,
  ChunkDocumentOptions,
  ChunkDocumentResult,
} from './chunking-types.js';
import type { TokenCounter } from './token-counter.js';

export interface ChunkingProviderOptions {
  readonly maxTokens?: number | undefined;
  readonly overlapTokens?: number | undefined;
  readonly strategy?: ChunkDocumentOptions['strategy'];
  readonly tokenCounter?: TokenCounter | undefined;
}

export interface ChunkingProvider extends Provider<'chunking'> {
  chunk(
    input: ChunkDocumentInput,
    ctx: ProcessingContext,
    options?: ChunkDocumentOptions | undefined,
  ): Promise<ChunkDocumentResult>;
}
