import {
  KnowledgeGraphConfigurationError,
  type RelationshipEntityRef,
  type RelationshipProvider,
} from '@knowledge-graph/contracts';
import { defineStage, flattenStageInput } from '@knowledge-graph/pipeline';
import type { GraphEdge } from '@knowledge-graph/graph-model';
import type { SourceTextRange } from '@knowledge-graph/contracts';
import type { StageDefinition, StageInputBag } from '@knowledge-graph/pipeline';

export interface RelationshipStageChunk {
  readonly id: string;
  readonly text: string;
  readonly range: SourceTextRange;
}

import type { RelationshipEngineConfig } from './relationship-engine-types.js';
import { synthesizeRelationships } from './synthesize-relationships.js';

export interface RelationshipStageEntityChunkResult {
  readonly chunkId: string;
  readonly entities: readonly RelationshipEntityRef[];
}

export interface RelationshipStageInput extends StageInputBag {
  readonly documentId?: string | undefined;
  readonly chunks?: readonly RelationshipStageChunk[] | undefined;
  readonly chunk?:
    | { readonly chunking: { readonly chunks: readonly RelationshipStageChunk[] } }
    | undefined;
  readonly entities?:
    | { readonly entities: readonly RelationshipStageEntityChunkResult[] }
    | undefined;
}

export interface RelationshipStageOutput extends StageInputBag {
  readonly relationships: readonly GraphEdge[];
  readonly prunedRelationshipIds: readonly string[];
}

export interface CreateRelationshipStageOptions {
  readonly providers: readonly RelationshipProvider[];
  readonly engine?: RelationshipEngineConfig | undefined;
  readonly allowedTypes?: readonly string[] | undefined;
}

export function createRelationshipExtractionStage(
  options: CreateRelationshipStageOptions,
): StageDefinition<RelationshipStageInput, RelationshipStageOutput> {
  const { providers, engine, allowedTypes } = options;
  if (providers.length === 0) {
    throw new KnowledgeGraphConfigurationError(
      'Relationship stage requires at least one RelationshipProvider.',
    );
  }

  const cacheConfig = {
    providers: providers.map((provider) => provider.name).sort(),
    allowedTypes:
      allowedTypes === undefined ? null : [...allowedTypes],
  };

  return defineStage({
    id: 'relationships',
    version: '1',
    scope: 'document',
    dependsOn: ['chunk'],
    cacheConfig,
    run: async (ctx, bag, item) => {
      const input = flattenStageInput(bag, 'chunk');
      const documentId = input.documentId ?? item?.documentId;
      const chunks = input.chunks ?? input.chunk?.chunking.chunks;
      if (documentId === undefined || chunks === undefined) {
        throw new KnowledgeGraphConfigurationError(
          'Relationship stage requires a document id and its chunks.',
        );
      }

      const entitiesByChunk = new Map<string, readonly RelationshipEntityRef[]>();
      for (const entry of input.entities?.entities ?? []) {
        entitiesByChunk.set(entry.chunkId, entry.entities);
      }

      const mentions = [];
      for (const chunk of chunks) {
        const extractInput = {
          documentId,
          chunkId: chunk.id,
          text: chunk.text,
          chunkRange: chunk.range,
          entities: entitiesByChunk.get(chunk.id),
        };
        for (const provider of providers) {
          const result = await provider.extract(extractInput, ctx, {
            allowedTypes,
          });
          mentions.push(...result.mentions);
        }
      }

      const synthesized = await synthesizeRelationships(mentions, engine);
      return {
        relationships: synthesized.edges,
        prunedRelationshipIds: synthesized.prunedIds,
      };
    },
  });
}