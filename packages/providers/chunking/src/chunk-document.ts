import { normalizeSourceText } from './normalize-source-text.js';
import { assignChunkIds } from './assign-chunk-ids.js';
import {
  buildFixedChunkSpans,
  buildRecursiveChunkSpans,
} from './chunk-spans.js';
import type {
  ChunkDocumentInput,
  ChunkDocumentOptions,
  ChunkDocumentResult,
} from './chunking-types.js';
import {
  createApproximateTokenCounter,
  DEFAULT_MAX_CHUNK_TOKENS,
  DEFAULT_OVERLAP_TOKENS,
  type TokenCounter,
} from './token-counter.js';

export interface ChunkDocumentRuntimeOptions extends ChunkDocumentOptions {
  readonly tokenCounter?: TokenCounter | undefined;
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

  const spans =
    strategy === 'fixed'
      ? buildFixedChunkSpans(normalized, input.parsed, spanOptions)
      : buildRecursiveChunkSpans(normalized, input.parsed, spanOptions);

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
