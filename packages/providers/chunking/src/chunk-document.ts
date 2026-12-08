import {
  KnowledgeGraphConfigurationError,
  KnowledgeGraphValidationError,
  type EmbeddingProvider,
  type ProcessingContext,
  type SourceTextRange,
} from '@caeher/knowledge-graph-contracts';

import { assignChunkIds } from './assign-chunk-ids.js';
import type {
  ChunkDocumentInput,
  ChunkDocumentOptions,
  ChunkDocumentResult,
} from './chunking-types.js';
import { normalizeSourceText } from './normalize-source-text.js';
import { splitSemantically } from './semantic-split.js';
import { TextSplitter } from './text-splitter.js';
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
  assertSizes(maxTokens, overlapTokens);
  const splitter = new TextSplitter(input.source, input.parsed, {
    maxTokens,
    overlapTokens,
    tokenCounter,
  });

  let ranges: readonly SourceTextRange[];
  switch (strategy) {
    case 'fixed':
      ranges = splitter.fixed();
      break;
    case 'recursive':
      ranges = splitter.recursive();
      break;
    case 'semantic': {
      const { embeddingProvider, processingContext } = options;
      if (embeddingProvider === undefined || processingContext === undefined) {
        throw new KnowledgeGraphConfigurationError(
          'Semantic chunking requires embeddingProvider and processingContext.',
        );
      }
      ranges = await splitSemantically(input.source, splitter, {
        maxTokens,
        embeddingProvider,
        processingContext,
        semantic: options.semantic ?? {
          breakpoint: {
            mode: 'percentile',
            percentile: DEFAULT_SEMANTIC_PERCENTILE,
          },
        },
      });
      break;
    }
    default: {
      const _exhaustive: never = strategy;
      return _exhaustive;
    }
  }

  const chunks = await assignChunkIds(
    input.documentId,
    input.source,
    ranges,
    normalized.detectedLanguage,
  );
  return { normalized, chunks };
}

function assertSizes(maxTokens: number, overlapTokens: number): void {
  const issues = [];
  if (!Number.isInteger(maxTokens) || maxTokens < 1) {
    issues.push({ path: 'maxTokens', reason: 'Expected a positive integer.' });
  }
  if (!Number.isInteger(overlapTokens) || overlapTokens < 0) {
    issues.push({
      path: 'overlapTokens',
      reason: 'Expected a non-negative integer.',
    });
  }
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }
}
