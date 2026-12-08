import {
  KnowledgeGraphConfigurationError,
  compareIds,
  type JsonValue,
  type ParsedDocument,
  type RelationshipEntityRef,
  type RelationshipMention,
  type RelationshipProvider,
  type RelationshipWarning,
  type SourceTextRange,
} from '@caeher/knowledge-graph-contracts';
import type { GraphEdge, NodeInput } from '@caeher/knowledge-graph-graph-model';
import { defineStage } from '@caeher/knowledge-graph-pipeline';
import type {
  StageDefinition,
  StageInputBag,
} from '@caeher/knowledge-graph-pipeline';

import type { ChunkExtractionCache } from '../graph-builder/chunk-extraction-cache.js';
import { providerCacheIdentity } from '../graph-builder/provider-cache-identity.js';
import {
  extractRelationships,
  flattenRelationshipProviders,
  relationshipInputsFrom,
  type RelationshipExtraction,
} from './relationship-inputs.js';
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
  readonly chunking?:
    { readonly chunks: readonly RelationshipStageChunk[] } | undefined;
  readonly chunk?:
    | {
        readonly chunking: {
          readonly chunks: readonly RelationshipStageChunk[];
        };
      }
    | undefined;
  readonly entities?:
    | readonly RelationshipStageEntityChunkResult[]
    | { readonly entities: readonly RelationshipStageEntityChunkResult[] }
    | undefined;
  readonly parse?:
    { readonly document?: ParsedDocument | undefined } | undefined;
  readonly normalize?:
    { readonly parsed?: ParsedDocument | undefined } | undefined;
}

export interface RelationshipStageOutput extends StageInputBag {
  readonly relationships: readonly GraphEdge[];
  /** Menciones sin consolidar, para agregarlas con las de otros documentos. */
  readonly mentions: readonly RelationshipMention[];
  /** Nodos que necesitan las menciones y que no crea ninguna otra etapa. */
  readonly nodes: readonly NodeInput[];
  readonly prunedRelationshipIds: readonly string[];
  readonly warnings: readonly RelationshipWarning[];
}

export interface RelationshipStageDocument {
  readonly documentId: string;
  readonly path?: string | undefined;
  readonly title?: string | undefined;
}

export interface CreateRelationshipStageOptions {
  readonly providers: readonly RelationshipProvider[];
  readonly engine?: RelationshipEngineConfig | undefined;
  readonly allowedTypes?: readonly string[] | undefined;
  readonly dependsOn?: readonly string[] | undefined;
  readonly chunkCache?: ChunkExtractionCache | undefined;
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

  // Un extractor de corpus depende de otros documentos: su salida no es reutilizable.
  const storable = flattenRelationshipProviders(providers).every(
    (provider) => provider.scope !== 'corpus',
  );

  return defineStage({
    id: 'relationships',
    version: '2',
    scope: 'document',
    dependsOn: options.dependsOn ?? ['chunk'],
    storable,
    cacheConfig: {
      providers: flattenRelationshipProviders(providers).map(
        providerCacheIdentity,
      ),
      allowedTypes: allowedTypes === undefined ? null : [...allowedTypes],
      engine:
        engine === undefined
          ? null
          : (JSON.parse(JSON.stringify(engine)) as JsonValue),
    },
    run: async (ctx, bag, item) => {
      const extraction = await extractRelationships(
        providers,
        relationshipInputsFrom(bag, item?.documentId),
        ctx,
        { allowedTypes, cache: options.chunkCache },
      );
      const synthesized = await synthesizeRelationships(
        extraction.mentions,
        engine,
      );
      return {
        relationships: synthesized.edges,
        prunedRelationshipIds: synthesized.prunedIds,
        ...extraction,
      };
    },
  });
}

/**
 * Ejecuta los extractores que comparan documentos entre sí: ven el corpus
 * completo y, si la hay, la indexación vectorial ya terminada.
 */
export function createCorpusRelationshipStage(options: {
  readonly id: string;
  readonly providers: readonly RelationshipProvider[];
  readonly documents: readonly RelationshipStageDocument[];
  readonly dependsOn: readonly string[];
}): StageDefinition<StageInputBag, RelationshipExtraction & StageInputBag> {
  return defineStage({
    id: options.id,
    version: '1',
    scope: 'global',
    storable: false,
    dependsOn: options.dependsOn,
    run: async (ctx, bag) => {
      const inputs = [...options.documents]
        .sort((left, right) => compareIds(left.documentId, right.documentId))
        .flatMap((document) => {
          const outputs = Object.fromEntries(
            options.dependsOn.flatMap((stageId) => {
              const byDocument = bag[stageId] as
                Readonly<Record<string, unknown>> | undefined;
              const output = byDocument?.[document.documentId];
              return output === undefined ? [] : [[stageId, output]];
            }),
          );
          if (!('chunk' in outputs)) {
            return [];
          }
          return relationshipInputsFrom(
            { ...document, ...outputs },
            document.documentId,
          );
        });
      for (const provider of options.providers) {
        await provider.prepare?.(inputs, ctx);
      }
      return {
        ...(await extractRelationships(options.providers, inputs, ctx)),
      };
    },
  });
}
