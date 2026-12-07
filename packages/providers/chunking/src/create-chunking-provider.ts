import type { ProcessingContext } from '@knowledge-graph/contracts';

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
  } = {
    maxTokens: options.maxTokens ?? DEFAULT_MAX_CHUNK_TOKENS,
    overlapTokens: options.overlapTokens ?? DEFAULT_OVERLAP_TOKENS,
    strategy: options.strategy ?? 'recursive',
    tokenCounter: options.tokenCounter,
  };

  return {
    name: 'default-chunking',
    version: '1.0.0',
    kind: 'chunking',
    execution: 'local',
    capabilities: ['normalization', 'fixed-size', 'recursive'],
    chunk(
      input: ChunkDocumentInput,
      _ctx: ProcessingContext,
      callOptions?: ChunkDocumentOptions | undefined,
    ): Promise<ChunkDocumentResult> {
      return chunkDocument(input, {
        maxTokens: callOptions?.maxTokens ?? defaults.maxTokens,
        overlapTokens: callOptions?.overlapTokens ?? defaults.overlapTokens,
        strategy: callOptions?.strategy ?? defaults.strategy,
        tokenCounter: defaults.tokenCounter,
      });
    },
  };
}
