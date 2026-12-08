import {
  compareIds,
  type DocumentChunk,
  type DocumentKeyword,
  type GraphStorageProvider,
  type KnowledgeGraphLimits,
  type RelationshipMention,
  type SourceDocumentOrigin,
} from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';
import {
  normalizeNodeInput,
  type NodeInput,
} from '@caeher/knowledge-graph-graph-model';
import { defineStage } from '@caeher/knowledge-graph-pipeline';
import type {
  StageDefinition,
  StageInputBag,
} from '@caeher/knowledge-graph-pipeline';

import {
  readEntityIdentityFromMetadata,
  resolveRedirectChain,
} from '../../entity-identity/entity-identity-state.js';
import type { GraphExtensionState } from '../../extensions/graph-extensions.js';
import type { RelationshipEngineConfig } from '../../relationships/relationship-engine-types.js';
import type { RelationshipExtraction } from '../../relationships/relationship-inputs.js';
import { synthesizeRelationships } from '../../relationships/synthesize-relationships.js';
import { applyEntityRedirects } from '../apply-entity-redirects.js';
import {
  materializeDocumentGraph,
  mergeMaterializedGraphs,
  type MaterializedGraph,
} from '../materialize-graph.js';
import type { OrphanNodePolicy } from '../orphan-node-policy.js';
import {
  reconcileGraph,
  type ReconcileGraphReport,
} from '../reconcile-graph.js';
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

export type GraphBuildPersistStageOutput = ReconcileGraphReport;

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

function readEntityChunks(
  value: unknown,
): readonly GraphBuildEntityChunkResult[] {
  const record = asRecord(value);
  const entities = record['entities'];
  return Array.isArray(entities)
    ? (entities as readonly GraphBuildEntityChunkResult[])
    : [];
}

function readExtraction(
  value: unknown,
): Pick<RelationshipExtraction, 'mentions' | 'nodes'> {
  const { mentions, nodes } = asRecord(value);
  return {
    mentions: Array.isArray(mentions)
      ? (mentions as readonly RelationshipMention[])
      : [],
    nodes: Array.isArray(nodes) ? (nodes as readonly NodeInput[]) : [],
  };
}

/** Documentos con salida en todas las etapas: los demás conservan su evidencia. */
function completedDocumentIds(
  input: StageInputBag,
  dependencyIds: readonly string[],
  documentIds: readonly string[],
): string[] {
  return documentIds
    .filter((id) =>
      dependencyIds.every((stageId) => id in asRecord(input[stageId])),
    )
    .sort(compareIds);
}

/**
 * Envuelve la escritura: decide cuándo ocurre y cómo se busca la evidencia anterior.
 * `write` recibe la estrategia de búsqueda de {@link ReconcileGraphOptions.lookup}.
 */
export type GraphBuildCommit = (
  documentIds: readonly string[],
  write: (lookup: 'scan' | 'desired') => Promise<ReconcileGraphReport>,
) => Promise<ReconcileGraphReport>;

export interface GraphBuildPersistResultRef {
  current: ReconcileGraphReport | undefined;
}

export function createGraphBuildPersistStage(options: {
  readonly storage: GraphStorageProvider;
  readonly events: EventBus;
  readonly limits: KnowledgeGraphLimits;
  readonly workspaceId: string;
  readonly minKeywordScore: number;
  readonly documents: readonly PersistStageDocumentData[];
  readonly dependsOn: readonly string[];
  /** Etapa de alcance global con relaciones entre documentos. */
  readonly corpusStageId?: string | undefined;
  /** Etapas de extensiones por documento o globales, con nodos y menciones opcionales. */
  readonly documentExtensionIds: readonly string[];
  readonly globalExtensionIds: readonly string[];
  readonly validate: GraphExtensionState['validate'];
  readonly removedDocumentIds: readonly string[];
  readonly orphanNodes: OrphanNodePolicy;
  readonly engine?: RelationshipEngineConfig | undefined;
  readonly indexesChunks?: boolean | undefined;
  readonly commit?: GraphBuildCommit | undefined;
  readonly resultRef?: GraphBuildPersistResultRef | undefined;
}): StageDefinition<GraphBuildPersistStageInput, GraphBuildPersistStageOutput> {
  const byId = new Map(
    options.documents.map((document) => [document.documentId, document]),
  );
  const documentStageIds = [
    ...options.dependsOn,
    ...options.documentExtensionIds,
  ];
  const globalStageIds = [
    ...(options.corpusStageId === undefined ? [] : [options.corpusStageId]),
    ...options.globalExtensionIds,
  ];
  return defineStage({
    id: 'persist',
    version: '1',
    scope: 'global',
    storable: false,
    dependsOn: [...documentStageIds, ...globalStageIds],
    run: async (ctx, input) => {
      const ids = completedDocumentIds(input, documentStageIds, [
        ...byId.keys(),
      ]);
      const now = new Date().toISOString();
      const corpus = globalStageIds.map((id) => readExtraction(input[id]));
      const mentions: RelationshipMention[] = corpus.flatMap((extraction) => [
        ...extraction.mentions,
      ]);
      const parts: MaterializedGraph[] = [];
      for (const documentId of ids) {
        const document = byId.get(documentId);
        if (document === undefined) {
          continue;
        }
        const chunkBag = asRecord(input['chunk'])[documentId];
        const keywordBag = asRecord(input['keywords'])[documentId];
        const entityBag = asRecord(input['entities'])[documentId];
        const extractions = [
          'relationships',
          ...options.documentExtensionIds,
        ].map((id) => readExtraction(asRecord(input[id])[documentId]));
        mentions.push(...extractions.flatMap((item) => item.mentions));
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
              extraNodes: extractions.flatMap((item) => item.nodes),
              engine: options.engine,
              minKeywordScore: options.minKeywordScore,
            },
            now,
          ),
        );
      }
      // Umbrales y poda miran el grafo completo, no cada documento por separado.
      const synthesized = await synthesizeRelationships(
        mentions,
        options.engine,
      );
      const extracted = mergeMaterializedGraphs(
        [
          ...parts,
          {
            nodes: corpus.flatMap((extraction) =>
              extraction.nodes.map((node) =>
                normalizeNodeInput({ ...node, createdAt: now, updatedAt: now }),
              ),
            ),
            edges: [...synthesized.edges],
          },
        ],
        options.engine,
      );
      options.validate(extracted.nodes, extracted.edges);
      const write = async (
        lookup: 'scan' | 'desired',
      ): Promise<ReconcileGraphReport> => {
        const identity = readEntityIdentityFromMetadata(
          await options.storage.getGraphMetadata(ctx),
        );
        return reconcileGraph(
          {
            storage: options.storage,
            events: options.events,
            limits: options.limits,
            ctx,
          },
          await applyEntityRedirects(extracted, identity, options.engine),
          {
            documentIds: new Set([...ids, ...options.removedDocumentIds]),
            orphanNodes: options.orphanNodes,
            engine: options.engine,
            indexesChunks: options.indexesChunks,
            lookup,
            curatedNodeIds: new Set(
              [...identity.redirects.keys()].map((id) =>
                resolveRedirectChain(identity.redirects, id),
              ),
            ),
          },
        );
      };
      const result = await (options.commit === undefined
        ? write('scan')
        : options.commit(ids, write));
      if (options.resultRef !== undefined) {
        options.resultRef.current = result;
      }
      return result;
    },
  });
}
