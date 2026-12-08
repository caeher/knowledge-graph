import { defineStage } from '@caeher/knowledge-graph-pipeline';
import type {
  StageDefinition,
  StageInputBag,
} from '@caeher/knowledge-graph-pipeline';
import {
  KnowledgeGraphConfigurationError,
  type EntityMention,
  type EntityProvider,
  type ExtractEntitiesOptions,
} from '@caeher/knowledge-graph-contracts';
import type {
  ChunkStageOutput,
  DocumentChunk,
} from '@caeher/knowledge-graph-provider-chunking';

export interface EntityStageInput extends StageInputBag {
  /** Por defecto, el documento que procesa el pipeline. */
  readonly documentId?: string | undefined;
  /** Por defecto, los de la etapa `chunk`. */
  readonly chunks?: readonly DocumentChunk[] | undefined;
  readonly chunk?: ChunkStageOutput | undefined;
}

export interface EntityStageChunkResult {
  readonly chunkId: string;
  readonly mentions: readonly EntityMention[];
}

export interface EntityStageOutput extends StageInputBag {
  readonly entities: readonly EntityStageChunkResult[];
}

export function createEntityStage(
  provider: EntityProvider,
  options?: ExtractEntitiesOptions | undefined,
): StageDefinition<EntityStageInput, EntityStageOutput> {
  const cacheConfig = {
    provider: provider.name,
    version: provider.version,
    allowedTypes: options?.schema ? [...options.schema.allowedTypes] : null,
  };

  return defineStage({
    id: 'entities',
    version: '2',
    scope: 'document',
    dependsOn: ['chunk'],
    cacheConfig,
    run: async (ctx, input, item) => {
      const documentId = input.documentId ?? item?.documentId;
      const chunks = input.chunks ?? input.chunk?.chunking.chunks;
      if (documentId === undefined || chunks === undefined) {
        throw new KnowledgeGraphConfigurationError(
          'Entity stage requires a document id and its chunks.',
        );
      }
      const entities: EntityStageChunkResult[] = [];
      for (const chunk of chunks) {
        const result = await provider.extract(
          {
            documentId,
            chunkId: chunk.id,
            text: chunk.text,
            chunkRange: chunk.range,
          },
          ctx,
          options,
        );
        entities.push({
          chunkId: chunk.id,
          mentions: result.mentions,
        });
      }
      return { entities };
    },
  });
}
