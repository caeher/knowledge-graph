import {
  KnowledgeGraphNotFoundError,
  type CacheProvider,
  type GraphStorageProvider,
  type KnowledgeGraphLimits,
  type ProcessingContext,
  type VectorStorageProvider,
} from '@knowledge-graph/contracts';
import type { EventBus } from '@knowledge-graph/event-system';
import type { GraphEdge, GraphNode, Provenance } from '@knowledge-graph/graph-model';
import {
  PIPELINE_STAGE_CACHE_NAMESPACE,
  pipelineDocumentCacheTag,
} from '@knowledge-graph/pipeline';

import { DEFAULT_NODE_VECTOR_COLLECTIONS } from '../manual-graph/vector-cleanup.js';
import { listIndexedVectorCollections } from '../vectors/vector-index-service.js';
import type { VectorIndexServiceDeps } from '../vectors/vector-index-service.js';
import { ORPHAN_NODE_METADATA_KEY } from './ingest-document-keys.js';
import {
  resolveOrphanNodePolicy,
  type OrphanNodePolicy,
} from './orphan-node-policy.js';

const LIST_PAGE_SIZE = 256;

function sliceBatches<T>(items: readonly T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size));
  }
  return batches;
}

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
  /** Cuando es false, solo se retira evidencia del grafo (un rebuild reindexará). */
  readonly deleteVectors?: boolean | undefined;
}

export interface RetireDocumentEvidenceReport {
  readonly documentIds: readonly string[];
  readonly nodesUpdated: number;
  readonly nodesRemoved: number;
  readonly nodesMarkedOrphan: number;
  readonly edgesUpdated: number;
  readonly edgesRemoved: number;
}

function shouldDropProvenance(
  item: Provenance,
  retired: ReadonlySet<string>,
): boolean {
  if (item.origin === 'manual') {
    return false;
  }
  return item.documentId !== undefined && retired.has(item.documentId);
}

function remainingProvenance(
  items: readonly Provenance[],
  retired: ReadonlySet<string>,
): Provenance[] {
  return items.filter((item) => !shouldDropProvenance(item, retired));
}

function edgeWeightAndConfidence(provenance: readonly Provenance[]): {
  readonly weight: number;
  readonly confidence: number;
} {
  const confidences = provenance
    .map((item) => item.confidence)
    .filter((value): value is number => value !== undefined);
  return {
    weight: Math.max(1, provenance.length),
    confidence:
      confidences.length === 0 ? 1 : Math.min(1, Math.max(...confidences)),
  };
}

function withoutOrphanFlag(
  metadata: GraphNode['metadata'],
): GraphNode['metadata'] {
  if (!(ORPHAN_NODE_METADATA_KEY in metadata)) {
    return metadata;
  }
  const next: Record<string, (typeof metadata)[string]> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (key !== ORPHAN_NODE_METADATA_KEY) {
      next[key] = value;
    }
  }
  return next;
}

function withOrphanFlag(metadata: GraphNode['metadata']): GraphNode['metadata'] {
  return { ...metadata, [ORPHAN_NODE_METADATA_KEY]: true };
}

async function deleteDocumentVectors(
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
  const retired = new Set(uniqueIds);
  const orphanPolicy = resolveOrphanNodePolicy(options?.orphanNodes);
  const now = new Date().toISOString();
  const remainingIncident = new Set<string>();
  const edgesToUpdate: GraphEdge[] = [];
  const edgesToDelete: string[] = [];

  for await (const edge of deps.storage.iterateEdges(
    { limit: LIST_PAGE_SIZE },
    deps.ctx,
  )) {
    const provenance = remainingProvenance(edge.provenance, retired);
    if (provenance.length === edge.provenance.length) {
      remainingIncident.add(edge.source);
      remainingIncident.add(edge.target);
      continue;
    }
    if (provenance.length === 0) {
      edgesToDelete.push(edge.id);
      continue;
    }
    const metrics = edgeWeightAndConfidence(provenance);
    edgesToUpdate.push({
      ...edge,
      provenance,
      weight: metrics.weight,
      confidence: metrics.confidence,
      updatedAt: now,
    });
    remainingIncident.add(edge.source);
    remainingIncident.add(edge.target);
  }

  if (edgesToDelete.length > 0) {
    for (const id of edgesToDelete) {
      const [edge] = await deps.storage.getEdges([id], deps.ctx);
      if (edge !== undefined) {
        deps.events.emit('relationship:removed', {
          relationshipId: edge.id,
          previous: edge,
        });
      }
    }
    for (const batch of sliceBatches(
      edgesToDelete,
      deps.limits.maxBatchItems,
    )) {
      await deps.storage.deleteEdges(batch, deps.ctx);
    }
  }
  if (edgesToUpdate.length > 0) {
    await deps.storage.upsertEdges(edgesToUpdate, deps.ctx);
    for (const edge of edgesToUpdate) {
      deps.events.emit('relationship:updated', { relationship: edge });
    }
  }

  const nodesToUpdate: GraphNode[] = [];
  const nodesToDelete: string[] = [];
  let nodesMarkedOrphan = 0;

  for await (const node of deps.storage.iterateNodes(
    { limit: LIST_PAGE_SIZE },
    deps.ctx,
  )) {
    const provenance = remainingProvenance(node.provenance, retired);
    if (provenance.length === node.provenance.length) {
      continue;
    }
    if (provenance.length === 0 && !remainingIncident.has(node.id)) {
      switch (orphanPolicy) {
        case 'delete':
          nodesToDelete.push(node.id);
          break;
        case 'keep':
          nodesToUpdate.push({
            ...node,
            provenance,
            weight: 1,
            updatedAt: now,
          });
          break;
        case 'mark':
          nodesToUpdate.push({
            ...node,
            provenance,
            weight: 1,
            metadata: withOrphanFlag(node.metadata),
            updatedAt: now,
          });
          nodesMarkedOrphan += 1;
          break;
        default: {
          const _exhaustive: never = orphanPolicy;
          return _exhaustive;
        }
      }
      continue;
    }
    nodesToUpdate.push({
      ...node,
      provenance,
      weight: Math.max(1, provenance.length),
      metadata: withoutOrphanFlag(node.metadata),
      updatedAt: now,
    });
  }

  if (nodesToUpdate.length > 0) {
    await deps.storage.upsertNodes(nodesToUpdate, deps.ctx);
    for (const node of nodesToUpdate) {
      deps.events.emit('node:updated', { node });
    }
  }
  if (nodesToDelete.length > 0) {
    for (const id of nodesToDelete) {
      const [node] = await deps.storage.getNodes([id], deps.ctx);
      if (node !== undefined) {
        deps.events.emit('node:removed', {
          nodeId: node.id,
          previous: node,
        });
      }
    }
    for (const batch of sliceBatches(
      nodesToDelete,
      deps.limits.maxBatchItems,
    )) {
      await deps.storage.deleteNodes(batch, { cascade: true }, deps.ctx);
    }
  }

  if (options?.deleteVectors !== false) {
    await deleteDocumentVectors(deps, uniqueIds);
  }
  await invalidateDocumentCaches(deps.cache, uniqueIds, deps.ctx);

  return {
    documentIds: uniqueIds,
    nodesUpdated: nodesToUpdate.length,
    nodesRemoved: nodesToDelete.length,
    nodesMarkedOrphan,
    edgesUpdated: edgesToUpdate.length,
    edgesRemoved: edgesToDelete.length,
  };
}
