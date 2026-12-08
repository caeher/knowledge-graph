import {
  assertNotCancelled,
  type EmbeddingProvider,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import { chunkDocument } from './chunk-document.js';
import type {
  ChunkDocumentInput,
  ChunkDocumentOptions,
  ChunkDocumentResult,
} from './chunking-types.js';
import type {
  ChunkingProvider,
  ChunkingProviderOptions,
} from './chunking-provider.js';
import type { SemanticChunkingOptions } from './semantic-chunk-types.js';
import {
  DEFAULT_MAX_CHUNK_TOKENS,
  DEFAULT_OVERLAP_TOKENS,
  type TokenCounter,
} from './token-counter.js';

export function createChunkingProvider(
  options: ChunkingProviderOptions = {},
): ChunkingProvider {
  const defaults: {
    readonly maxTokens: number;
    readonly overlapTokens: number;
    readonly strategy: NonNullable<ChunkDocumentOptions['strategy']>;
    readonly tokenCounter: TokenCounter | undefined;
    readonly embeddingProvider: EmbeddingProvider | undefined;
    readonly semantic: SemanticChunkingOptions | undefined;
  } = {
    maxTokens: options.maxTokens ?? DEFAULT_MAX_CHUNK_TOKENS,
    overlapTokens: options.overlapTokens ?? DEFAULT_OVERLAP_TOKENS,
    strategy: options.strategy ?? 'recursive',
    tokenCounter: options.tokenCounter,
    embeddingProvider: options.embeddingProvider,
    semantic: options.semantic,
  };

  const capabilities: ChunkingProvider['capabilities'] =
    defaults.embeddingProvider === undefined
      ? ['normalization', 'fixed-size', 'recursive']
      : ['normalization', 'fixed-size', 'recursive', 'semantic'];

  return {
    name: 'default-chunking',
    version: '1.0.0',
    kind: 'chunking',
    execution: 'local',
    capabilities,
    async chunk(
      input: ChunkDocumentInput,
      ctx: ProcessingContext,
      callOptions?: ChunkDocumentOptions | undefined,
    ): Promise<ChunkDocumentResult> {
      assertNotCancelled(ctx);
      const strategy = callOptions?.strategy ?? defaults.strategy;
      return chunkDocument(input, {
        maxTokens: callOptions?.maxTokens ?? defaults.maxTokens,
        overlapTokens: callOptions?.overlapTokens ?? defaults.overlapTokens,
        strategy,
        semantic: callOptions?.semantic ?? defaults.semantic,
        tokenCounter: defaults.tokenCounter,
        embeddingProvider: defaults.embeddingProvider,
        processingContext: strategy === 'semantic' ? ctx : undefined,
      });
    },
  };
}
