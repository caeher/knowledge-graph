import type {
  ParsedDocument,
  ParseDocumentResult,
} from '@knowledge-graph/contracts';
import { defineStage } from '@knowledge-graph/pipeline';
import type { StageDefinition, StageInputBag } from '@knowledge-graph/pipeline';

import { chunkDocument } from './chunk-document.js';
import type {
  ChunkDocumentResult,
  NormalizedSource,
} from './chunking-types.js';
import { normalizeSourceText } from './normalize-source-text.js';
import type { ChunkingProviderOptions } from './chunking-provider.js';
import {
  DEFAULT_MAX_CHUNK_TOKENS,
  DEFAULT_OVERLAP_TOKENS,
} from './token-counter.js';

export interface NormalizeStageInput extends StageInputBag {
  readonly source: string;
  readonly parse?: ParseDocumentResult | undefined;
}

export interface NormalizeStageOutput extends StageInputBag {
  readonly normalized: NormalizedSource;
  readonly source: string;
  readonly parsed?: ParsedDocument | undefined;
}

export interface ChunkStageInput extends NormalizeStageOutput {
  readonly documentId: string;
}

export interface ChunkStageOutput extends StageInputBag {
  readonly chunking: ChunkDocumentResult;
}

export function createNormalizeStage(): StageDefinition<
  NormalizeStageInput,
  NormalizeStageOutput
> {
  return defineStage({
    id: 'normalize',
    version: '1',
    scope: 'document',
    dependsOn: ['parse'],
    run: async (_ctx, input) => {
      const normalized = normalizeSourceText({ source: input.source });
      const output: NormalizeStageOutput = {
        normalized,
        source: input.source,
      };
      if (input.parse !== undefined) {
        return { ...output, parsed: input.parse.document };
      }
      return output;
    },
  });
}

export function createChunkStage(
  options: ChunkingProviderOptions = {},
): StageDefinition<ChunkStageInput, ChunkStageOutput> {
  const maxTokens = options.maxTokens ?? DEFAULT_MAX_CHUNK_TOKENS;
  const overlapTokens = options.overlapTokens ?? DEFAULT_OVERLAP_TOKENS;
  const strategy = options.strategy ?? 'recursive';
  const embeddingProvider = options.embeddingProvider;
  const semantic = options.semantic;

  return defineStage({
    id: 'chunk',
    version: '1',
    scope: 'document',
    dependsOn: ['normalize'],
    cacheConfig: {
      maxTokens,
      overlapTokens,
      strategy,
      ...(semantic === undefined
        ? {}
        : {
            semanticWindowSentences: semantic.windowSentences ?? null,
            semanticBreakpointMode: semantic.breakpoint.mode,
            semanticBreakpointPercentile:
              semantic.breakpoint.mode === 'percentile'
                ? semantic.breakpoint.percentile
                : null,
            semanticBreakpointThreshold:
              semantic.breakpoint.mode === 'threshold'
                ? semantic.breakpoint.threshold
                : null,
            semanticMinTokens: semantic.minTokens ?? null,
          }),
      embeddingProviderName: embeddingProvider?.name ?? null,
    },
    run: async (ctx, input) => {
      const parsed = input.parsed;
      if (parsed === undefined) {
        throw new Error('Chunk stage requires parsed document from parse step');
      }
      const chunking = await chunkDocument(
        {
          documentId: input.documentId,
          source: input.source,
          parsed,
        },
        {
          maxTokens,
          overlapTokens,
          strategy,
          semantic,
          embeddingProvider,
          processingContext: strategy === 'semantic' ? ctx : undefined,
        },
      );
      return { chunking };
    },
  });
}
