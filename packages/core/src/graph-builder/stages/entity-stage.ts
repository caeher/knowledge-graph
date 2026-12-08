import {
  KnowledgeGraphConfigurationError,
  type DocumentChunk,
  type EntityMention,
  type EntityProvider,
  type RelationshipEntityRef,
} from '@caeher/knowledge-graph-contracts';
import { deriveNodeId } from '@caeher/knowledge-graph-graph-model';
import {
  defineStage,
  flattenStageInput,
} from '@caeher/knowledge-graph-pipeline';
import type {
  StageDefinition,
  StageInputBag,
} from '@caeher/knowledge-graph-pipeline';

import {
  extractChunkWithCache,
  type ChunkExtractionCache,
} from '../chunk-extraction-cache.js';
import { providerCacheIdentity } from '../provider-cache-identity.js';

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
  chunkCache?: ChunkExtractionCache,
): StageDefinition<GraphBuildEntityStageInput, GraphBuildEntityStageOutput> {
  return defineStage({
    id: 'entities',
    version: '2',
    scope: 'document',
    dependsOn: ['chunk'],
    cacheConfig: {
      providers: providers.map(providerCacheIdentity),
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
          const result = await extractChunkWithCache(
            chunkCache,
            provider,
            documentId,
            { text: chunk.text },
            ctx,
            () =>
              provider.extract(
                {
                  documentId,
                  chunkId: chunk.id,
                  text: chunk.text,
                  chunkRange: chunk.range,
                },
                ctx,
              ),
          );
          for (const mention of result.mentions) {
            if (mention.confidence >= minConfidence) {
              mentions.push(mention);
            }
          }
        }
        const refs: RelationshipEntityRef[] = [];
        const seen = new Set<string>();
        for (const mention of mentions) {
          const canonical = mention.canonical ?? mention.text;
          const id = await deriveNodeId({
            workspaceId,
            type: mention.type,
            canonicalKey: canonical,
          });
          // Una referencia por aparición: la co-ocurrencia por frase la necesita.
          const key = `${id}:${String(mention.range.start)}`;
          if (seen.has(key)) {
            continue;
          }
          seen.add(key);
          refs.push({
            id,
            label: canonical,
            type: mention.type,
            textRange: mention.range,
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
