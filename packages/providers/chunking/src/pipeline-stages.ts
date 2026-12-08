import {
  KnowledgeGraphConfigurationError,
  selectDocumentParser,
  type DocumentParserProvider,
  type ParsedDocument,
  type ParseDocumentInput,
  type ParseDocumentOptions,
  type ParseDocumentResult,
} from '@caeher/knowledge-graph-contracts';
import {
  defineStage,
  flattenStageInput,
} from '@caeher/knowledge-graph-pipeline';
import type {
  StageDefinition,
  StageInputBag,
} from '@caeher/knowledge-graph-pipeline';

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

/** Datos del documento: `PipelineDocument.data`. */
export interface ParseStageInput
  extends StageInputBag, Omit<ParseDocumentInput, 'content'> {
  readonly source: string;
}

export interface ParseStageOptions extends ParseDocumentOptions {
  readonly parsers: readonly DocumentParserProvider[];
}

/** Interpreta `source` con el parser adecuado a su MIME o extensión. */
export function createParseStage(
  options: ParseStageOptions,
): StageDefinition<ParseStageInput, ParseDocumentResult & StageInputBag> {
  return defineStage({
    id: 'parse',
    version: '1',
    scope: 'document',
    cacheConfig: {
      parser: options.parser ?? null,
      parsers: options.parsers.map(({ name, version }) => ({ name, version })),
    },
    run: async (ctx, input) => {
      const parseInput: ParseDocumentInput = {
        content: input.source,
        mimeType: input.mimeType,
        fileExtension: input.fileExtension,
        title: input.title,
        origin: input.origin,
        encoding: input.encoding,
      };
      const parser = selectDocumentParser(options.parsers, parseInput, options);
      if (parser === undefined) {
        throw new KnowledgeGraphConfigurationError(
          'No registered parser supports the document.',
          {
            context: {
              mimeType: input.mimeType,
              fileExtension: input.fileExtension,
            },
          },
        );
      }
      const result = await parser.parse(parseInput, ctx);
      return { document: result.document, warnings: result.warnings };
    },
  });
}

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
  /** Por defecto, el documento que procesa el pipeline. */
  readonly documentId?: string | undefined;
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
    version: '2',
    scope: 'document',
    dependsOn: ['parse'],
    run: async (_ctx, input) => {
      // En formatos binarios los rangos se refieren al texto extraído.
      const source = input.parse?.document.text ?? input.source;
      const normalized = normalizeSourceText({ source });
      const output: NormalizeStageOutput = { normalized, source };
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
  const tokenCounter = options.tokenCounter;

  return defineStage({
    id: 'chunk',
    version: '2',
    scope: 'document',
    dependsOn: ['normalize'],
    storable: tokenCounter === undefined || tokenCounter.id !== undefined,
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
      tokenCounter: tokenCounter?.id ?? null,
      embedding:
        strategy === 'semantic' && embeddingProvider !== undefined
          ? {
              name: embeddingProvider.name,
              version: embeddingProvider.version,
              model:
                embeddingProvider.defaultModel ??
                embeddingProvider.embeddingVectorSpace?.model ??
                null,
            }
          : null,
    },
    run: async (ctx, bag, item) => {
      const input = flattenStageInput(bag, 'normalize');
      const documentId = input.documentId ?? item?.documentId;
      const parsed = input.parsed;
      if (parsed === undefined || documentId === undefined) {
        throw new KnowledgeGraphConfigurationError(
          'Chunk stage requires a document id and the parsed document.',
        );
      }
      const chunking = await chunkDocument(
        {
          documentId,
          source: input.source,
          parsed,
        },
        {
          maxTokens,
          overlapTokens,
          strategy,
          semantic,
          embeddingProvider,
          tokenCounter,
          processingContext: strategy === 'semantic' ? ctx : undefined,
        },
      );
      return { chunking };
    },
  });
}
