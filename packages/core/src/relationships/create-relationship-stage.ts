import {
  KnowledgeGraphConfigurationError,
  type ParsedDocument,
  type RelationshipEntityRef,
  type RelationshipProvider,
  type RelationshipWarning,
  type SourceTextRange,
} from '@knowledge-graph/contracts';
import type { GraphEdge } from '@knowledge-graph/graph-model';
import { defineStage, flattenStageInput } from '@knowledge-graph/pipeline';
import type { StageDefinition, StageInputBag } from '@knowledge-graph/pipeline';

import type { RelationshipEngineConfig } from './relationship-engine-types.js';
import { synthesizeRelationships } from './synthesize-relationships.js';

export interface RelationshipStageChunk {
  readonly id: string;
  readonly text: string;
  readonly range: SourceTextRange;
}

export interface RelationshipStageEntityChunkResult {
  readonly chunkId: string;
  readonly entities: readonly RelationshipEntityRef[];
}

export interface RelationshipStageInput extends StageInputBag {
  readonly documentId?: string | undefined;
  readonly path?: string | undefined;
  readonly title?: string | undefined;
  readonly aliases?: readonly string[] | undefined;
  readonly chunks?: readonly RelationshipStageChunk[] | undefined;
  readonly chunk?:
    | { readonly chunking: { readonly chunks: readonly RelationshipStageChunk[] } }
    | undefined;
  readonly entities?:
    | readonly RelationshipStageEntityChunkResult[]
    | { readonly entities: readonly RelationshipStageEntityChunkResult[] }
    | undefined;
  readonly parse?: { readonly document?: ParsedDocument | undefined } | undefined;
  readonly normalize?: { readonly parsed?: ParsedDocument | undefined } | undefined;
}

export interface RelationshipStageOutput extends StageInputBag {
  readonly relationships: readonly GraphEdge[];
  readonly prunedRelationshipIds: readonly string[];
  readonly warnings: readonly RelationshipWarning[];
}

function entityChunksFrom(
  value: RelationshipStageInput['entities'],
): readonly RelationshipStageEntityChunkResult[] {
  if (value === undefined) {
    return [];
  }
  if ('entities' in value) {
    return value.entities;
  }
  return value;
}

export interface CreateRelationshipStageOptions {
  readonly providers: readonly RelationshipProvider[];
  readonly engine?: RelationshipEngineConfig | undefined;
  readonly allowedTypes?: readonly string[] | undefined;
  readonly dependsOn?: readonly string[] | undefined;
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
    dependsOn: options.dependsOn ?? ['chunk'],
    cacheConfig,
    run: async (ctx, bag, item) => {
      const input = flattenStageInput(
        bag,
        'chunk',
        'normalize',
        'parse',
        'entities',
      );
      const documentId = input.documentId ?? item?.documentId;
      const chunks = input.chunks ?? input.chunk?.chunking.chunks;
      if (documentId === undefined || chunks === undefined) {
        throw new KnowledgeGraphConfigurationError(
          'Relationship stage requires a document id and its chunks.',
        );
      }

      const parsed = input.normalize?.parsed ?? input.parse?.document;
      const rawEntities = input.entities;
      const entityChunks = entityChunksFrom(rawEntities);
      const entitiesByChunk = new Map<string, readonly RelationshipEntityRef[]>();
      for (const entry of entityChunks) {
        entitiesByChunk.set(entry.chunkId, entry.entities);
      }

      const mentions = [];
      const warnings: RelationshipWarning[] = [];
      for (const chunk of chunks) {
        const entities = entitiesByChunk.get(chunk.id);
        const extractInput = {
          documentId,
          chunkId: chunk.id,
          text: chunk.text,
          chunkRange: chunk.range,
          ...(entities !== undefined ? { entities } : {}),
          ...(parsed !== undefined ? { parsed } : {}),
          ...(input.path !== undefined ? { path: input.path } : {}),
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.aliases !== undefined ? { aliases: input.aliases } : {}),
        };
        for (const provider of providers) {
          const result = await provider.extract(extractInput, ctx, {
            allowedTypes,
          });
          mentions.push(...result.mentions);
          if (result.warnings !== undefined) {
            warnings.push(...result.warnings);
          }
        }
      }

      const synthesized = await synthesizeRelationships(mentions, engine);
      return {
        relationships: synthesized.edges,
        prunedRelationshipIds: synthesized.prunedIds,
        warnings,
      };
    },
  });
}