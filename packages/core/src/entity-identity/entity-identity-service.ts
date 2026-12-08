import {
  KnowledgeGraphValidationError,
  type GraphStorageProvider,
  type ProcessingContext,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import type {
  KnowledgeGraphEventMap,
  KnowledgeGraphEventName,
} from '@caeher/knowledge-graph-event-system';
import {
  normalizeProvenance,
  type GraphEdge,
  type GraphNode,
  type ProvenanceInput,
} from '@caeher/knowledge-graph-graph-model';

import { createExecutionId } from '../execution-id.js';
import type { GraphEventBuffer } from '../manual-graph/graph-event-buffer.js';
import { updateGraphMetadata } from '../consistency/update-graph-metadata.js';
import {
  clearPendingVectors,
  recordPendingVectors,
} from '../consistency/vector-journal.js';
import {
  DEFAULT_NODE_VECTOR_COLLECTIONS,
  deleteVectorsForNodeIds,
} from '../manual-graph/vector-cleanup.js';
import {
  emptyEntityIdentityState,
  parseEntityIdentityState,
  readEntityIdentityFromMetadata,
  resolveRedirectChain,
  withEntityIdentityOnMetadata,
} from './entity-identity-state.js';
import type {
  EntityIdentityState,
  EntityMergeInput,
  EntityMergeProposeResult,
  EntityMergeRecord,
  EntityMergeResult,
  EntityMergeReviewCandidate,
  EntityMergeReviewCandidateInput,
  EntitySplitResult,
} from './entity-identity-types.js';
import { entityPairKey, pairKeysForIds } from './entity-pair-key.js';
import { mergeEntityNodes } from './merge-node-properties.js';
import {
  buildMergedEdges,
  mergeEdgesGroup,
  redirectEdge,
} from './merge-relationships.js';
import {
  redirectVectorsToCanonical,
  restoreVectorsByCollection,
  snapshotVectorsByCollection,
} from './entity-vector-snapshot.js';

export interface EntityIdentityServiceContext {
  readonly storage: GraphStorageProvider;
  readonly vectorStorage: VectorStorageProvider | undefined;
  readonly events: import('@caeher/knowledge-graph-event-system').EventBus;
  readonly eventBuffer: GraphEventBuffer | undefined;
  readonly vectorCollections: readonly string[];
  readonly indexedCollections: (
    ctx: ProcessingContext,
  ) => Promise<readonly string[]>;
  readonly processingContext: ProcessingContext;
}

function emitEvent<K extends KnowledgeGraphEventName>(
  ctx: EntityIdentityServiceContext,
  type: K,
  payload: KnowledgeGraphEventMap[K],
): void {
  if (ctx.eventBuffer === undefined) {
    ctx.events.emit(type, payload);
    return;
  }
  ctx.eventBuffer.emit(ctx.events, type, payload);
}

function cloneNode(node: GraphNode): GraphNode {
  return structuredClone(node);
}

function cloneEdge(edge: GraphEdge): GraphEdge {
  return structuredClone(edge);
}

function uniqueNodes(nodes: readonly GraphNode[]): GraphNode[] {
  const byId = new Map<string, GraphNode>();
  for (const node of nodes) {
    byId.set(node.id, cloneNode(node));
  }
  return [...byId.values()];
}

function normalizeMergeIds(sourceIds: readonly string[]): string[] {
  const ids = [...new Set(sourceIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length < 2) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'sourceIds',
        reason:
          'At least two distinct node ids are required to merge entities.',
      },
    ]);
  }
  return ids;
}

async function loadIdentityState(
  ctx: EntityIdentityServiceContext,
): Promise<EntityIdentityState> {
  const metadata = await ctx.storage.getGraphMetadata(ctx.processingContext);
  return readEntityIdentityFromMetadata(metadata);
}

async function saveIdentityState(
  ctx: EntityIdentityServiceContext,
  state: EntityIdentityState,
): Promise<void> {
  await updateGraphMetadata(ctx.storage, ctx.processingContext, (metadata) =>
    withEntityIdentityOnMetadata(metadata, state),
  );
}

async function vectorCollections(
  ctx: EntityIdentityServiceContext,
): Promise<readonly string[]> {
  return [
    ...DEFAULT_NODE_VECTOR_COLLECTIONS,
    ...ctx.vectorCollections,
    ...(await ctx.indexedCollections(ctx.processingContext)),
  ];
}

/** Cada id resuelto con todos los ids que hoy redirigen a él. */
function clusterOf(state: EntityIdentityState, id: string): string[] {
  return [
    id,
    ...[...state.redirects.keys()].filter(
      (key) => resolveRedirectChain(state.redirects, key) === id,
    ),
  ];
}

/** Pares entre grupos distintos: lo ya fusionado no se vuelve a comparar. */
function crossPairKeys(
  state: EntityIdentityState,
  resolvedIds: readonly string[],
): string[] {
  const clusters = [...new Set(resolvedIds)].map((id) => clusterOf(state, id));
  const keys: string[] = [];
  for (const [index, left] of clusters.entries()) {
    for (const right of clusters.slice(index + 1)) {
      for (const leftId of left) {
        for (const rightId of right) {
          keys.push(entityPairKey(leftId, rightId));
        }
      }
    }
  }
  return keys;
}

function appendEvidence(
  node: GraphNode,
  evidence: readonly ProvenanceInput[] | undefined,
): GraphNode {
  if (evidence === undefined || evidence.length === 0) {
    return node;
  }
  const normalized = evidence.map((item) => normalizeProvenance(item));
  const seen = new Set(node.provenance.map((item) => JSON.stringify(item)));
  const provenance = [...node.provenance];
  for (const item of normalized) {
    const key = JSON.stringify(item);
    if (!seen.has(key)) {
      seen.add(key);
      provenance.push(item);
    }
  }
  return { ...node, provenance };
}

export async function entityResolveId(
  ctx: EntityIdentityServiceContext,
  id: string,
): Promise<string> {
  const state = await loadIdentityState(ctx);
  return resolveRedirectChain(state.redirects, id);
}

export async function entityGetNode(
  ctx: EntityIdentityServiceContext,
  id: string,
): Promise<GraphNode | undefined> {
  const resolved = await entityResolveId(ctx, id);
  const [node] = await ctx.storage.getNodes([resolved], ctx.processingContext);
  return node;
}

export async function entityMerge(
  ctx: EntityIdentityServiceContext,
  input: EntityMergeInput,
): Promise<EntityMergeResult> {
  const sourceIds = normalizeMergeIds(input.sourceIds);
  const requestedCanonicalId = input.canonicalId ?? sourceIds[0]!;
  if (!sourceIds.includes(requestedCanonicalId)) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'canonicalId',
        reason: `Canonical id "${requestedCanonicalId}" must be included in sourceIds.`,
      },
    ]);
  }

  const state = await loadIdentityState(ctx);
  const canonicalId = resolveRedirectChain(
    state.redirects,
    requestedCanonicalId,
  );
  const resolvedIds = sourceIds.map((id) =>
    resolveRedirectChain(state.redirects, id),
  );
  const uniqueResolved = [...new Set(resolvedIds)];
  if (uniqueResolved.length < 2) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'sourceIds',
        reason: 'Merged sources must resolve to at least two distinct nodes.',
      },
    ]);
  }

  const pairKeys = crossPairKeys(state, uniqueResolved);
  if (input.authorship.kind === 'automatic') {
    if (pairKeys.some((key) => state.rejectedPairKeys.has(key))) {
      throw new KnowledgeGraphValidationError([
        {
          path: 'sourceIds',
          reason:
            'This merge was rejected manually and cannot be applied automatically.',
        },
      ]);
    }
  } else {
    // Una decisión manual posterior anula el rechazo anterior.
    for (const key of pairKeys) {
      state.rejectedPairKeys.delete(key);
    }
  }

  const nodesRaw = await ctx.storage.getNodes(
    uniqueResolved,
    ctx.processingContext,
  );
  const missing = uniqueResolved.filter(
    (id, index) => nodesRaw[index] === undefined,
  );
  if (missing.length > 0) {
    throw new KnowledgeGraphValidationError(
      missing.map((id) => ({
        path: 'sourceIds',
        reason: `Node "${id}" does not exist.`,
      })),
    );
  }
  const nodes = uniqueNodes(
    nodesRaw.filter((node): node is GraphNode => node !== undefined),
  );
  const mergeSet = new Set(nodes.map((node) => node.id));
  const absorbedIds = nodes
    .map((node) => node.id)
    .filter((id) => id !== canonicalId);

  const { edges: incidentEdges } = await ctx.storage.getNeighbors(
    { nodeIds: [...mergeSet], direction: 'both' },
    ctx.processingContext,
  );
  const snapshotEdges = incidentEdges.map(cloneEdge);
  const snapshotNodes = nodes.map(cloneNode);

  const collections = await vectorCollections(ctx);
  const vectorSnapshots =
    ctx.vectorStorage === undefined
      ? {}
      : await snapshotVectorsByCollection(
          ctx.vectorStorage,
          collections,
          [...mergeSet],
          ctx.processingContext,
        );

  const redirectMap = new Map<string, string>();
  for (const id of mergeSet) {
    redirectMap.set(id, canonicalId);
  }
  const { edges: mergedEdges, removedEdgeIds } = await buildMergedEdges(
    incidentEdges,
    redirectMap,
  );

  let mergedNode = mergeEntityNodes({
    canonicalId,
    nodes,
    defaultProperties: input.properties,
    propertyKeys: input.propertyKeys,
  });
  mergedNode = appendEvidence(mergedNode, input.evidence);

  if (ctx.vectorStorage !== undefined) {
    await recordPendingVectors(ctx.storage, absorbedIds, ctx.processingContext);
  }
  await ctx.storage.deleteEdges(removedEdgeIds, ctx.processingContext);
  for (const edge of incidentEdges) {
    emitEvent(ctx, 'relationship:removed', {
      relationshipId: edge.id,
      previous: edge,
    });
  }

  await ctx.storage.upsertNodes([mergedNode], ctx.processingContext);
  emitEvent(ctx, 'node:updated', { node: mergedNode });

  await ctx.storage.upsertEdges(mergedEdges, ctx.processingContext);
  for (const relationship of mergedEdges) {
    emitEvent(ctx, 'relationship:created', { relationship });
  }

  if (absorbedIds.length > 0) {
    const absorbedSnapshots = await ctx.storage.getNodes(
      absorbedIds,
      ctx.processingContext,
    );
    await ctx.storage.deleteNodes(
      absorbedIds,
      { cascade: true },
      ctx.processingContext,
    );
    for (const [index, id] of absorbedIds.entries()) {
      const previous = absorbedSnapshots[index];
      emitEvent(
        ctx,
        'node:removed',
        previous === undefined ? { nodeId: id } : { nodeId: id, previous },
      );
    }
  }

  const mergedAt = new Date().toISOString();
  const recordId = createExecutionId('entity-merge');
  const record = {
    id: recordId,
    canonicalId,
    sourceIds: [...sourceIds],
    absorbedIds,
    evidence: input.evidence ?? [],
    score: input.score,
    authorship: input.authorship,
    mergedAt,
    sequence: nextSequence(state),
    snapshot: {
      nodes: snapshotNodes,
      edges: snapshotEdges,
      vectors: vectorSnapshots,
    },
  };

  for (const id of absorbedIds) {
    state.redirects.set(id, canonicalId);
  }
  state.mergeRecords.set(recordId, record);
  const mergedPairKeys = new Set([...pairKeys, ...pairKeysForIds(sourceIds)]);
  state.reviewCandidates = state.reviewCandidates.filter(
    (candidate) =>
      !pairKeysForIds(candidate.sourceIds).some((key) =>
        mergedPairKeys.has(key),
      ),
  );
  await saveIdentityState(ctx, state);

  await redirectVectorsToCanonical(
    ctx.vectorStorage,
    collections,
    canonicalId,
    absorbedIds,
    ctx.processingContext,
  );
  await clearPendingVectors(ctx.storage, absorbedIds, ctx.processingContext);

  emitEvent(ctx, 'node:merged', {
    mergedNode,
    mergedNodeIds: [...absorbedIds],
  });

  return { record, node: mergedNode };
}

function nextSequence(state: EntityIdentityState): number {
  let last = 0;
  for (const record of state.mergeRecords.values()) {
    last = Math.max(last, record.sequence ?? 0);
  }
  return last + 1;
}

function isLaterMerge(
  candidate: EntityMergeRecord,
  record: EntityMergeRecord,
): boolean {
  const bySequence = (candidate.sequence ?? 0) - (record.sequence ?? 0);
  return bySequence === 0
    ? candidate.mergedAt > record.mergedAt
    : bySequence > 0;
}

/**
 * Relaciones tras deshacer la fusión: las originales que siguen vigentes más
 * las añadidas después, que permanecen en el nodo canónico.
 */
async function edgesAfterSplit(
  ctx: EntityIdentityServiceContext,
  state: EntityIdentityState,
  record: EntityMergeRecord,
  currentIncident: readonly GraphEdge[],
): Promise<readonly GraphEdge[]> {
  const restoredIds = new Set(record.snapshot.nodes.map((node) => node.id));
  const currentIds = new Set(currentIncident.map((edge) => edge.id));
  const resolveNow = (id: string): string =>
    resolveRedirectChain(state.redirects, id);
  const resolveSplit = (id: string): string =>
    restoredIds.has(id) ? id : resolveNow(id);

  const derivedIds = new Set<string>();
  const restored: GraphEdge[] = [];
  for (const edge of record.snapshot.edges) {
    const merged = await redirectEdge(edge, resolveNow);
    if (merged !== undefined) {
      derivedIds.add(merged.id);
      // Eliminada después de la fusión: no debe reaparecer.
      if (!currentIds.has(merged.id)) {
        continue;
      }
    }
    const moved =
      resolveSplit(edge.source) !== edge.source ||
      resolveSplit(edge.target) !== edge.target;
    const next = moved ? await redirectEdge(edge, resolveSplit) : edge;
    if (next !== undefined) {
      restored.push(next);
    }
  }

  const neighborIds = [
    ...new Set(restored.flatMap((edge) => [edge.source, edge.target])),
  ].filter((id) => !restoredIds.has(id));
  const neighbors =
    neighborIds.length === 0
      ? []
      : await ctx.storage.getNodes(neighborIds, ctx.processingContext);
  const available = new Set(restoredIds);
  for (const node of neighbors) {
    if (node !== undefined) {
      available.add(node.id);
    }
  }

  const groups = new Map<string, GraphEdge[]>();
  for (const edge of [
    ...restored.filter(
      (item) => available.has(item.source) && available.has(item.target),
    ),
    ...currentIncident.filter((item) => !derivedIds.has(item.id)),
  ]) {
    groups.set(edge.id, [...(groups.get(edge.id) ?? []), edge]);
  }
  return [...groups.values()].map(mergeEdgesGroup);
}

export async function entitySplit(
  ctx: EntityIdentityServiceContext,
  mergeRecordId: string,
): Promise<EntitySplitResult> {
  const state = await loadIdentityState(ctx);
  const record = state.mergeRecords.get(mergeRecordId);
  if (record === undefined) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'mergeRecordId',
        reason: `Merge record "${mergeRecordId}" does not exist.`,
      },
    ]);
  }

  const { canonicalId, absorbedIds, snapshot } = record;
  const later = [...state.mergeRecords.values()].find(
    (candidate) =>
      candidate.id !== record.id &&
      isLaterMerge(candidate, record) &&
      candidate.snapshot.nodes.some((node) => node.id === canonicalId),
  );
  if (later !== undefined) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'mergeRecordId',
        reason: `Merge "${later.id}" was applied later to "${canonicalId}"; split it first.`,
      },
    ]);
  }

  const collections = await vectorCollections(ctx);

  const { edges: currentIncident } = await ctx.storage.getNeighbors(
    { nodeIds: [canonicalId], direction: 'both' },
    ctx.processingContext,
  );
  const nextEdges = await edgesAfterSplit(ctx, state, record, currentIncident);
  await ctx.storage.deleteEdges(
    currentIncident.map((edge) => edge.id),
    ctx.processingContext,
  );
  for (const edge of currentIncident) {
    emitEvent(ctx, 'relationship:removed', {
      relationshipId: edge.id,
      previous: edge,
    });
  }

  const [previousCanonical] = await ctx.storage.getNodes(
    [canonicalId],
    ctx.processingContext,
  );
  await ctx.storage.deleteNodes(
    [canonicalId],
    { cascade: true },
    ctx.processingContext,
  );
  emitEvent(
    ctx,
    'node:removed',
    previousCanonical === undefined
      ? { nodeId: canonicalId }
      : { nodeId: canonicalId, previous: previousCanonical },
  );

  await ctx.storage.upsertNodes(snapshot.nodes, ctx.processingContext);
  for (const node of snapshot.nodes) {
    emitEvent(ctx, 'node:created', { node });
  }
  await ctx.storage.upsertEdges(nextEdges, ctx.processingContext);
  for (const relationship of nextEdges) {
    emitEvent(ctx, 'relationship:created', { relationship });
  }

  await deleteVectorsForNodeIds(
    ctx.vectorStorage,
    collections,
    [canonicalId, ...absorbedIds],
    ctx.processingContext,
  );
  if (ctx.vectorStorage !== undefined) {
    await restoreVectorsByCollection(
      ctx.vectorStorage,
      snapshot.vectors,
      ctx.processingContext,
    );
  }

  for (const id of absorbedIds) {
    state.redirects.delete(id);
  }
  // Separar es una decisión manual: una fusión automática no debe repetirla.
  for (const key of crossPairKeys(
    state,
    snapshot.nodes.map((node) => node.id),
  )) {
    state.rejectedPairKeys.add(key);
  }
  state.mergeRecords.delete(mergeRecordId);
  await saveIdentityState(ctx, state);

  return { restoredNodeIds: snapshot.nodes.map((node) => node.id) };
}

export async function entityReviewList(
  ctx: EntityIdentityServiceContext,
): Promise<readonly EntityMergeReviewCandidate[]> {
  const state = await loadIdentityState(ctx);
  return state.reviewCandidates;
}

export async function entityReviewPropose(
  ctx: EntityIdentityServiceContext,
  input: EntityMergeReviewCandidateInput,
): Promise<EntityMergeProposeResult> {
  const sourceIds = normalizeMergeIds(input.sourceIds);
  const state = await loadIdentityState(ctx);
  const resolvedIds = sourceIds.map((id) =>
    resolveRedirectChain(state.redirects, id),
  );
  if (new Set(resolvedIds).size < 2) {
    return {
      accepted: false,
      reason: 'Sources resolve to fewer than two distinct entities.',
    };
  }
  for (const key of crossPairKeys(state, resolvedIds)) {
    if (state.rejectedPairKeys.has(key)) {
      return {
        accepted: false,
        reason:
          'This pair was rejected manually and will not be proposed again.',
      };
    }
  }

  // Con tres o más ids, el primer par no identifica al candidato.
  const candidateId = [...new Set(resolvedIds)].sort().join('\0');
  if (
    state.reviewCandidates.some((candidate) => candidate.id === candidateId)
  ) {
    return {
      accepted: false,
      reason: 'An identical candidate is already pending review.',
    };
  }

  const candidate: EntityMergeReviewCandidate = {
    id: candidateId,
    sourceIds: [...new Set(resolvedIds)],
    suggestedCanonicalId:
      input.suggestedCanonicalId === undefined
        ? undefined
        : resolveRedirectChain(state.redirects, input.suggestedCanonicalId),
    evidence: input.evidence ?? [],
    score: input.score,
    status: 'pending',
    proposedAt: new Date().toISOString(),
    authorship: input.authorship ?? { kind: 'automatic' },
  };
  state.reviewCandidates = [...state.reviewCandidates, candidate];
  await saveIdentityState(ctx, state);
  return { accepted: true, candidate };
}

export async function entityReviewConfirm(
  ctx: EntityIdentityServiceContext,
  candidateId: string,
  merge?: Partial<EntityMergeInput>,
): Promise<EntityMergeResult> {
  const state = await loadIdentityState(ctx);
  const candidate = state.reviewCandidates.find(
    (item) => item.id === candidateId,
  );
  if (candidate === undefined) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'candidateId',
        reason: `Review candidate "${candidateId}" was not found.`,
      },
    ]);
  }
  // `entityMerge` retira el candidato; si falla, sigue pendiente de revisión.
  return entityMerge(ctx, {
    sourceIds: candidate.sourceIds,
    canonicalId:
      merge?.canonicalId ??
      candidate.suggestedCanonicalId ??
      candidate.sourceIds[0],
    evidence: merge?.evidence ?? candidate.evidence,
    score: merge?.score ?? candidate.score,
    authorship: { kind: 'manual', actor: merge?.authorship?.actor },
    properties: merge?.properties,
    propertyKeys: merge?.propertyKeys,
  });
}

export async function entityReviewReject(
  ctx: EntityIdentityServiceContext,
  candidateId: string,
): Promise<void> {
  const state = await loadIdentityState(ctx);
  const candidate = state.reviewCandidates.find(
    (item) => item.id === candidateId,
  );
  if (candidate === undefined) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'candidateId',
        reason: `Review candidate "${candidateId}" was not found.`,
      },
    ]);
  }
  state.reviewCandidates = state.reviewCandidates.filter(
    (item) => item.id !== candidateId,
  );
  for (const key of pairKeysForIds(candidate.sourceIds)) {
    state.rejectedPairKeys.add(key);
  }
  await saveIdentityState(ctx, state);
}

export function parseEntityIdentityMetadata(
  value: unknown,
): EntityIdentityState {
  return parseEntityIdentityState(value);
}

export { emptyEntityIdentityState };
