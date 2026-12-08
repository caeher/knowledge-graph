import {
  KnowledgeGraphNotFoundError,
  type CacheProvider,
  type GraphStorageProvider,
  type KnowledgeGraphLimits,
  type ProcessingContext,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';
import {
  PIPELINE_STAGE_CACHE_NAMESPACE,
  pipelineDocumentCacheTag,
} from '@caeher/knowledge-graph-pipeline';

import { trySettlePendingVectors } from '../consistency/repair-vectors.js';
import { DEFAULT_NODE_VECTOR_COLLECTIONS } from '../manual-graph/vector-cleanup.js';
import { listIndexedVectorCollections } from '../vectors/vector-index-service.js';
import type { VectorIndexServiceDeps } from '../vectors/vector-index-service.js';
import type { RelationshipEngineConfig } from '../relationships/relationship-engine-types.js';
import {
  resolveOrphanNodePolicy,
  type OrphanNodePolicy,
} from './orphan-node-policy.js';
import { reconcileGraph } from './reconcile-graph.js';

export interface RetireDocumentEvidenceDeps {
  readonly storage: GraphStorageProvider;
  readonly events: EventBus;
  readonly limits: KnowledgeGraphLimits;
  readonly ctx: ProcessingContext;
  readonly cache?: CacheProvider | undefined;
  readonly vectorStorage?: VectorStorageProvider | undefined;
  readonly vectorIndexDeps?: VectorIndexServiceDeps | undefined;
  readonly extraVectorCollections?: readonly string[] | undefined;
}

export interface RetireDocumentEvidenceOptions {
  readonly orphanNodes?: OrphanNodePolicy | undefined;
  readonly engine?: RelationshipEngineConfig | undefined;
}

export interface RetireDocumentEvidenceReport {
  readonly documentIds: readonly string[];
  readonly nodesUpdated: number;
  readonly nodesRemoved: number;
  readonly nodesMarkedOrphan: number;
  readonly edgesUpdated: number;
  readonly edgesRemoved: number;
}

export async function deleteDocumentVectors(
  deps: RetireDocumentEvidenceDeps,
  documentIds: readonly string[],
): Promise<void> {
  const vectorStorage = deps.vectorStorage;
  if (vectorStorage === undefined || documentIds.length === 0) {
    return;
  }
  const indexed =
    deps.vectorIndexDeps === undefined
      ? []
      : await listIndexedVectorCollections(deps.vectorIndexDeps, deps.ctx);
  const collections = new Set<string>([
    ...DEFAULT_NODE_VECTOR_COLLECTIONS,
    ...(deps.extraVectorCollections ?? []),
    ...indexed,
  ]);
  for (const documentId of documentIds) {
    const filter = {
      op: 'eq' as const,
      field: { path: 'documentId' },
      value: documentId,
    };
    for (const collection of collections) {
      try {
        await vectorStorage.deleteByFilter(collection, filter, deps.ctx);
      } catch (error) {
        if (!(error instanceof KnowledgeGraphNotFoundError)) {
          throw error;
        }
      }
    }
  }
}

async function invalidateDocumentCaches(
  cache: CacheProvider | undefined,
  documentIds: readonly string[],
  ctx: ProcessingContext,
): Promise<void> {
  if (cache === undefined || documentIds.length === 0) {
    return;
  }
  await cache.invalidateByTags(
    documentIds.map(pipelineDocumentCacheTag),
    { namespace: PIPELINE_STAGE_CACHE_NAMESPACE },
    ctx,
  );
}

/**
 * Retira la evidencia extraída de los documentos indicados, recalcula peso y
 * confianza, borra relaciones vacías y aplica la política de huérfanos.
 * Conserva procedencia `manual`.
 */
export async function retireDocumentEvidence(
  deps: RetireDocumentEvidenceDeps,
  documentIds: readonly string[],
  options?: RetireDocumentEvidenceOptions,
): Promise<RetireDocumentEvidenceReport> {
  const uniqueIds = [...new Set(documentIds)];
  const empty: RetireDocumentEvidenceReport = {
    documentIds: uniqueIds,
    nodesUpdated: 0,
    nodesRemoved: 0,
    nodesMarkedOrphan: 0,
    edgesUpdated: 0,
    edgesRemoved: 0,
  };
  if (uniqueIds.length === 0) {
    return empty;
  }
  const report = await reconcileGraph(
    deps,
    { nodes: [], edges: [] },
    {
      documentIds: new Set(uniqueIds),
      orphanNodes: resolveOrphanNodePolicy(options?.orphanNodes),
      engine: options?.engine,
    },
  );
  try {
    await deleteDocumentVectors(deps, uniqueIds);
  } catch (error) {
    // El grafo ya cambió y sus chunks están anotados: otro intento los retirará.
    deps.ctx.signal.throwIfAborted();
    deps.ctx.logger.warn(
      'Failed to delete document vectors; they were kept pending for graph.repair().',
      { documentIds: uniqueIds, error },
    );
  }
  if (deps.vectorIndexDeps !== undefined) {
    await trySettlePendingVectors(
      {
        storage: deps.storage,
        index: deps.vectorIndexDeps,
        vectorCollections: deps.extraVectorCollections ?? [],
      },
      deps.ctx,
    );
  }
  await invalidateDocumentCaches(deps.cache, uniqueIds, deps.ctx);

  return {
    documentIds: uniqueIds,
    nodesUpdated: report.nodesUpserted,
    nodesRemoved: report.removedNodeIds.length,
    nodesMarkedOrphan: report.nodesMarkedOrphan,
    edgesUpdated: report.edgesUpserted,
    edgesRemoved: report.removedEdgeIds.length,
  };
}
