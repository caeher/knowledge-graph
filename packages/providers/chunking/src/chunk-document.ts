import type {
  EmbeddingProvider,
  ProcessingContext,
} from '@knowledge-graph/contracts';

import { assignChunkIds, type RawChunkSpan } from './assign-chunk-ids.js';
import {
  buildFixedChunkSpans,
  buildRecursiveChunkSpans,
} from './chunk-spans.js';
import type {
  ChunkDocumentInput,
  ChunkDocumentOptions,
  ChunkDocumentResult,
} from './chunking-types.js';
import { normalizeSourceText } from './normalize-source-text.js';
import { buildSemanticChunkSpans } from './semantic-chunk-spans.js';
import { DEFAULT_SEMANTIC_PERCENTILE } from './semantic-chunk-types.js';
import {
  createApproximateTokenCounter,
  DEFAULT_MAX_CHUNK_TOKENS,
  DEFAULT_OVERLAP_TOKENS,
  type TokenCounter,
} from './token-counter.js';

export interface ChunkDocumentRuntimeOptions extends ChunkDocumentOptions {
  readonly tokenCounter?: TokenCounter | undefined;
  readonly embeddingProvider?: EmbeddingProvider | undefined;
  readonly processingContext?: ProcessingContext | undefined;
}

export async function chunkDocument(
  input: ChunkDocumentInput,
  options: ChunkDocumentRuntimeOptions = {},
): Promise<ChunkDocumentResult> {
  const normalized = normalizeSourceText({ source: input.source });
  const tokenCounter = options.tokenCounter ?? createApproximateTokenCounter();
  const maxTokens = options.maxTokens ?? DEFAULT_MAX_CHUNK_TOKENS;
  const overlapTokens = options.overlapTokens ?? DEFAULT_OVERLAP_TOKENS;
  const strategy = options.strategy ?? 'recursive';
  const spanOptions = { maxTokens, overlapTokens, tokenCounter };

  let spans: readonly RawChunkSpan[];
  switch (strategy) {
    case 'fixed':
      spans = buildFixedChunkSpans(normalized, input.parsed, spanOptions);
      break;
    case 'recursive':
      spans = buildRecursiveChunkSpans(normalized, input.parsed, spanOptions);
      break;
    case 'semantic': {
      const embeddingProvider = options.embeddingProvider;
      const processingContext = options.processingContext;
      if (embeddingProvider === undefined || processingContext === undefined) {
        throw new Error(
          'Semantic chunking requires embeddingProvider and processingContext.',
        );
      }
      const semantic =
        options.semantic ??
        ({
          breakpoint: {
            mode: 'percentile',
            percentile: DEFAULT_SEMANTIC_PERCENTILE,
          },
        } as const);
      spans = await buildSemanticChunkSpans(normalized, input.parsed, {
        ...spanOptions,
        embeddingProvider,
        processingContext,
        semantic,
      });
      break;
    }
    default: {
      const _exhaustive: never = strategy;
      return _exhaustive;
    }
  }

  const nonEmptySpans = spans.filter(
    (span) => span.normalizedEnd > span.normalizedStart,
  );

  const chunks = await assignChunkIds(
    input.documentId,
    input.source,
    normalized.originalIndices,
    nonEmptySpans,
    normalized.detectedLanguage,
  );

  return { normalized, chunks };
}
