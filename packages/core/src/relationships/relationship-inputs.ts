import {
  KnowledgeGraphConfigurationError,
  type ExtractRelationshipsInput,
  type JsonValue,
  type ProcessingContext,
  type RelationshipMention,
  type RelationshipProvider,
  type RelationshipWarning,
  type SourceTextRange,
} from '@caeher/knowledge-graph-contracts';
import type { NodeInput } from '@caeher/knowledge-graph-graph-model';
import { flattenStageInput } from '@caeher/knowledge-graph-pipeline';

import {
  extractChunkWithCache,
  type ChunkExtractionCache,
} from '../graph-builder/chunk-extraction-cache.js';
import type {
  RelationshipStageEntityChunkResult,
  RelationshipStageInput,
} from './create-relationship-stage.js';

export interface RelationshipExtraction {
  readonly mentions: readonly RelationshipMention[];
  readonly nodes: readonly NodeInput[];
  readonly warnings: readonly RelationshipWarning[];
}

function entityChunksFrom(
  value: RelationshipStageInput['entities'],
): readonly RelationshipStageEntityChunkResult[] {
  if (value === undefined) {
    return [];
  }
  return 'entities' in value ? value.entities : value;
}

/** Una entrada por chunk a partir de las salidas de las etapas anteriores. */
export function relationshipInputsFrom(
  bag: RelationshipStageInput,
  itemDocumentId: string | undefined,
): readonly ExtractRelationshipsInput[] {
  const input = flattenStageInput(
    bag,
    'chunk',
    'normalize',
    'parse',
    'entities',
  );
  const documentId = input.documentId ?? itemDocumentId;
  const chunks =
    input.chunks ?? input.chunking?.chunks ?? input.chunk?.chunking.chunks;
  if (documentId === undefined || chunks === undefined) {
    throw new KnowledgeGraphConfigurationError(
      'Relationship stage requires a document id and its chunks.',
    );
  }
  const parsed = input.normalize?.parsed ?? input.parse?.document;
  const entitiesByChunk = new Map(
    entityChunksFrom(input.entities).map((entry) => [
      entry.chunkId,
      entry.entities,
    ]),
  );
  return chunks.map((chunk) => {
    const entities = entitiesByChunk.get(chunk.id);
    return {
      documentId,
      chunkId: chunk.id,
      text: chunk.text,
      chunkRange: chunk.range,
      ...(entities === undefined ? {} : { entities }),
      ...(parsed === undefined ? {} : { parsed }),
      ...(input.path === undefined ? {} : { path: input.path }),
      ...(input.title === undefined ? {} : { title: input.title }),
      ...(input.aliases === undefined ? {} : { aliases: input.aliases }),
    };
  });
}

/** Sustituye los extractores compuestos por sus miembros. */
export function flattenRelationshipProviders(
  providers: readonly RelationshipProvider[],
): readonly RelationshipProvider[] {
  return providers.flatMap((provider) =>
    provider.members === undefined
      ? [provider]
      : flattenRelationshipProviders(provider.members),
  );
}

interface CachedExtraction extends RelationshipExtraction {
  readonly chunkRange: SourceTextRange;
}

function rebaseRange(
  range: SourceTextRange,
  from: SourceTextRange,
  to: SourceTextRange,
): SourceTextRange {
  if (range.start === from.start && range.end === from.end) {
    return to;
  }
  const delta = to.start - from.start;
  return { start: range.start + delta, end: range.end + delta };
}

async function extractOne(
  provider: RelationshipProvider,
  input: ExtractRelationshipsInput,
  ctx: ProcessingContext,
  allowedTypes: readonly string[] | undefined,
  cache: ChunkExtractionCache | undefined,
): Promise<RelationshipExtraction> {
  const cached = await extractChunkWithCache<CachedExtraction>(
    cache,
    provider,
    input.documentId,
    {
      text: input.text,
      entities: (input.entities ?? []) as unknown as JsonValue,
      allowedTypes: allowedTypes === undefined ? null : [...allowedTypes],
    },
    ctx,
    async () => {
      const result = await provider.extract(input, ctx, { allowedTypes });
      return {
        mentions: result.mentions,
        nodes: result.nodes ?? [],
        warnings: result.warnings ?? [],
        chunkRange: input.chunkRange,
      };
    },
  );
  // El chunk pudo desplazarse o cambiar de id aunque su texto sea el mismo.
  return {
    nodes: cached.nodes,
    warnings: cached.warnings,
    mentions: cached.mentions
      .map((mention) =>
        cached.chunkRange.start === input.chunkRange.start &&
        cached.chunkRange.end === input.chunkRange.end
          ? mention
          : {
              ...mention,
              ...(mention.textRange === undefined
                ? {}
                : {
                    textRange: rebaseRange(
                      mention.textRange,
                      cached.chunkRange,
                      input.chunkRange,
                    ),
                  }),
            },
      )
      .map((mention) =>
        cache === undefined || provider.execution !== 'remote'
          ? mention
          : { ...mention, chunkId: input.chunkId },
      ),
  };
}

export async function extractRelationships(
  providers: readonly RelationshipProvider[],
  inputs: readonly ExtractRelationshipsInput[],
  ctx: ProcessingContext,
  options: {
    readonly allowedTypes?: readonly string[] | undefined;
    readonly cache?: ChunkExtractionCache | undefined;
  } = {},
): Promise<RelationshipExtraction> {
  const mentions: RelationshipMention[] = [];
  const nodes: NodeInput[] = [];
  const warnings: RelationshipWarning[] = [];
  for (const input of inputs) {
    ctx.signal.throwIfAborted();
    for (const provider of providers) {
      const result = await extractOne(
        provider,
        input,
        ctx,
        options.allowedTypes,
        options.cache,
      );
      mentions.push(...result.mentions);
      nodes.push(...result.nodes);
      warnings.push(...result.warnings);
    }
  }
  return { mentions, nodes, warnings };
}
