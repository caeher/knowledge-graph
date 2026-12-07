import type {
  DocumentChunk,
  DocumentKeyword,
  GraphStorageProvider,
  KnowledgeGraphLimits,
  SourceDocumentOrigin,
} from '@knowledge-graph/contracts';
import type { EventBus } from '@knowledge-graph/event-system';
import type { GraphEdge } from '@knowledge-graph/graph-model';
import { defineStage } from '@knowledge-graph/pipeline';
import type { StageDefinition, StageInputBag } from '@knowledge-graph/pipeline';

import {
  materializeDocumentGraph,
  mergeMaterializedGraphs,
} from '../materialize-graph.js';
import {
  persistGraphBatch,
  type PersistGraphBatchResult,
} from '../persist-graph-batch.js';
import type { GraphBuildEntityChunkResult } from './entity-stage.js';

export interface GraphBuildPersistStageInput extends StageInputBag {
  readonly documents?:
    | Readonly<
        Record<
          string,
          {
            readonly documentId?: string;
            readonly title?: string;
            readonly source?: string;
            readonly mimeType?: string;
            readonly origin?: SourceDocumentOrigin;
          }
        >
      >
    | undefined;
}

export type GraphBuildPersistStageOutput = PersistGraphBatchResult;

interface PersistStageDocumentData {
  readonly documentId: string;
  readonly title: string;
  readonly content: string;
  readonly mimeType?: string | undefined;
  readonly origin?: SourceDocumentOrigin | undefined;
}

function asRecord(value: unknown): Readonly<Record<string, unknown>> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Readonly<Record<string, unknown>>;
  }
  return {};
}

function readChunks(value: unknown): readonly DocumentChunk[] {
  const record = asRecord(value);
  const chunking = asRecord(record['chunking']);
  const chunks = chunking['chunks'] ?? record['chunks'];
  return Array.isArray(chunks) ? (chunks as readonly DocumentChunk[]) : [];
}

function readKeywords(value: unknown): readonly DocumentKeyword[] {
  const record = asRecord(value);
  const nested = asRecord(record['keywords']);
  const keywords = nested['keywords'] ?? record['keywords'];
  return Array.isArray(keywords)
    ? (keywords as readonly DocumentKeyword[])
    : [];
}

function readEntityChunks(value: unknown): readonly GraphBuildEntityChunkResult[] {
  const record = asRecord(value);
  const entities = record['entities'];
  return Array.isArray(entities)
    ? (entities as readonly GraphBuildEntityChunkResult[])
    : [];
}

function readRelationships(value: unknown): readonly GraphEdge[] {
  const record = asRecord(value);
  const relationships = record['relationships'];
  return Array.isArray(relationships)
    ? (relationships as readonly GraphEdge[])
    : [];
}

function documentIdsFrom(
  input: StageInputBag,
  dependencyIds: readonly string[],
): string[] {
  const ids = new Set<string>();
  for (const dependencyId of dependencyIds) {
    for (const documentId of Object.keys(asRecord(input[dependencyId]))) {
      ids.add(documentId);
    }
  }
  return [...ids];
}

export interface GraphBuildPersistResultRef {
  current: PersistGraphBatchResult | undefined;
}

export function createGraphBuildPersistStage(options: {
  readonly storage: GraphStorageProvider;
  readonly events: EventBus;
  readonly limits: KnowledgeGraphLimits;
  readonly workspaceId: string;
  readonly minKeywordScore: number;
  readonly documents: readonly PersistStageDocumentData[];
  readonly dependsOn: readonly string[];
  readonly resultRef?: GraphBuildPersistResultRef | undefined;
}): StageDefinition<GraphBuildPersistStageInput, GraphBuildPersistStageOutput> {
  const byId = new Map(
    options.documents.map((document) => [document.documentId, document]),
  );
  return defineStage({
    id: 'persist',
    version: '1',
    scope: 'global',
    storable: false,
    dependsOn: options.dependsOn,
    run: async (ctx, input) => {
      const ids = documentIdsFrom(input, options.dependsOn);
      const parts = [];
      for (const documentId of ids) {
        const document = byId.get(documentId);
        if (document === undefined) {
          continue;
        }
        const chunkBag = asRecord(input['chunk'])[documentId];
        const keywordBag = asRecord(input['keywords'])[documentId];
        const entityBag = asRecord(input['entities'])[documentId];
        const relationshipBag = asRecord(input['relationships'])[documentId];
        parts.push(
          await materializeDocumentGraph(
            {
              documentId,
              workspaceId: options.workspaceId,
              title: document.title,
              content: document.content,
              ...(document.mimeType === undefined
                ? {}
                : { mimeType: document.mimeType }),
              ...(document.origin === undefined
                ? {}
                : { origin: document.origin }),
              chunks: readChunks(chunkBag),
              keywords: readKeywords(keywordBag),
              entityChunks: readEntityChunks(entityBag),
              relationships: readRelationships(relationshipBag),
              minKeywordScore: options.minKeywordScore,
            },
            new Date().toISOString(),
          ),
        );
      }
      const merged = mergeMaterializedGraphs(parts);
      const result = await persistGraphBatch(
        {
          storage: options.storage,
          events: options.events,
          limits: options.limits,
          ctx,
        },
        merged,
      );
      if (options.resultRef !== undefined) {
        options.resultRef.current = result;
      }
      return result;
    },
  });
}
