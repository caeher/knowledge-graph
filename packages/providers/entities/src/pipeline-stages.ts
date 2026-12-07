import { defineStage } from '@knowledge-graph/pipeline';
import type { StageDefinition, StageInputBag } from '@knowledge-graph/pipeline';
import type {
  EntityMention,
  EntityProvider,
  ExtractEntitiesOptions,
} from '@knowledge-graph/contracts';
import type { DocumentChunk } from '@knowledge-graph/provider-chunking';

export interface EntityStageInput extends StageInputBag {
  readonly documentId: string;
  readonly chunks: readonly DocumentChunk[];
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
  const cacheConfig =
    options?.schema !== undefined
      ? { allowedTypes: [...options.schema.allowedTypes] }
      : {};

  return defineStage({
    id: 'entities',
    version: '1',
    scope: 'document',
    dependsOn: ['chunk'],
    cacheConfig,
    run: async (ctx, input) => {
      const entities: EntityStageChunkResult[] = [];
      for (const chunk of input.chunks) {
        const result = await provider.extract(
          {
            documentId: input.documentId,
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
