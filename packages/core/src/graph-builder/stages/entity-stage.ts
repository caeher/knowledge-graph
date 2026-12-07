import {
  KnowledgeGraphConfigurationError,
  type DocumentChunk,
  type EntityMention,
  type EntityProvider,
  type RelationshipEntityRef,
} from '@knowledge-graph/contracts';
import { deriveNodeId } from '@knowledge-graph/graph-model';
import { defineStage, flattenStageInput } from '@knowledge-graph/pipeline';
import type { StageDefinition, StageInputBag } from '@knowledge-graph/pipeline';

export interface GraphBuildEntityChunkResult {
  readonly chunkId: string;
  readonly mentions: readonly EntityMention[];
  readonly entities: readonly RelationshipEntityRef[];
}

export interface GraphBuildEntityStageInput extends StageInputBag {
  readonly documentId?: string | undefined;
  readonly chunk?:
    | { readonly chunking: { readonly chunks: readonly DocumentChunk[] } }
    | undefined;
  readonly chunks?: readonly DocumentChunk[] | undefined;
}

export interface GraphBuildEntityStageOutput extends StageInputBag {
  readonly entities: readonly GraphBuildEntityChunkResult[];
}

export function createGraphBuildEntityStage(
  providers: readonly EntityProvider[],
  workspaceId: string,
  minConfidence: number,
): StageDefinition<GraphBuildEntityStageInput, GraphBuildEntityStageOutput> {
  return defineStage({
    id: 'entities',
    version: '1',
    scope: 'document',
    dependsOn: ['chunk'],
    cacheConfig: {
      providers: providers.map(({ name, version }) => ({ name, version })),
      minConfidence,
    },
    run: async (ctx, bag, item) => {
      const input = flattenStageInput(bag, 'chunk');
      const documentId = input.documentId ?? item?.documentId;
      const chunks = input.chunks ?? input.chunk?.chunking.chunks;
      if (documentId === undefined || chunks === undefined) {
        throw new KnowledgeGraphConfigurationError(
          'Entity stage requires a document id and its chunks.',
        );
      }
      const entities: GraphBuildEntityChunkResult[] = [];
      for (const chunk of chunks) {
        const mentions: EntityMention[] = [];
        for (const provider of providers) {
          const result = await provider.extract(
            {
              documentId,
              chunkId: chunk.id,
              text: chunk.text,
              chunkRange: chunk.range,
            },
            ctx,
          );
          for (const mention of result.mentions) {
            if (mention.confidence >= minConfidence) {
              mentions.push(mention);
            }
          }
        }
        const refs: RelationshipEntityRef[] = [];
        for (const mention of mentions) {
          const canonical = mention.canonical ?? mention.text;
          refs.push({
            id: await deriveNodeId({
              workspaceId,
              type: mention.type,
              canonicalKey: canonical,
            }),
            label: canonical,
            type: mention.type,
          });
        }
        entities.push({
          chunkId: chunk.id,
          mentions,
          entities: refs,
        });
      }
      return { entities };
    },
  });
}
