import {
  KnowledgeGraphValidationError,
  type GraphStorageProvider,
  type ProcessingContext,
  type VectorStorageProvider,
} from '@knowledge-graph/contracts';
import type {
  KnowledgeGraphEventMap,
  KnowledgeGraphEventName,
} from '@knowledge-graph/event-system';
import {
  normalizeProvenance,
  type GraphEdge,
  type GraphNode,
  type ProvenanceInput,
} from '@knowledge-graph/graph-model';

import { createExecutionId } from '../execution-id.js';
import type { GraphEventBuffer } from '../manual-graph/graph-event-buffer.js';
import { DEFAULT_NODE_VECTOR_COLLECTIONS } from '../manual-graph/vector-cleanup.js';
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
  EntityMergeResult,
  EntityMergeReviewCandidate,
  EntityMergeReviewCandidateInput,
  EntitySplitResult,
} from './entity-identity-types.js';
import { pairKeysForIds } from './entity-pair-key.js';
import { mergeEntityNodes } from './merge-node-properties.js';
import { buildMergedEdges } from './merge-relationships.js';
import {
  deleteVectorsForIds,
  redirectVectorsToCanonical,
  restoreVectorsByCollection,
  snapshotVectorsByCollection,
} from './entity-vector-snapshot.js';

export interface EntityIdentityServiceContext {
  readonly storage: GraphStorageProvider;
  readonly vectorStorage: VectorStorageProvider | undefined;
  readonly events: import('@knowledge-graph/event-system').EventBus;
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
        reason: 'At least two distinct node ids are required to merge entities.',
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
  const metadata = await ctx.storage.getGraphMetadata(ctx.processingContext);
  await ctx.storage.upsertGraphMetadata(
    withEntityIdentityOnMetadata(metadata, state),
    ctx.processingContext,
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

function assertNotRejected(
  state: EntityIdentityState,
  ids: readonly string[],
  automatic: boolean,
): void {
  if (!automatic) {
    return;
  }
  for (const key of pairKeysForIds(ids)) {
    if (state.rejectedPairKeys.has(key)) {
      throw new KnowledgeGraphValidationError([
        {
          path: 'sourceIds',
          reason:
            'This merge was rejected manually and cannot be applied automatically.',
        },
      ]);
    }
  }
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
  const [node] = await ctx.storage.getNodes(
    [resolved],
    ctx.processingContext,
  );
  return node;
}

export async function entityMerge(
  ctx: EntityIdentityServiceContext,
  input: EntityMergeInput,
): Promise<EntityMergeResult> {
  const sourceIds = normalizeMergeIds(input.sourceIds);
  const canonicalId = input.canonicalId ?? sourceIds[0]!;
  if (!sourceIds.includes(canonicalId)) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'canonicalId',
        reason: `Canonical id "${canonicalId}" must be included in sourceIds.`,
      },
    ]);
  }

  const state = await loadIdentityState(ctx);
  assertNotRejected(state, sourceIds, input.authorship.kind === 'automatic');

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

  const nodesRaw = await ctx.storage.getNodes(
    uniqueResolved,
    ctx.processingContext,
  );
  const missing = uniqueResolved.filter((id, index) => nodesRaw[index] === undefined);
  if (missing.length > 0) {
    throw new KnowledgeGraphValidationError(
      missing.map((id) => ({
        path: 'sourceIds',
        reason: `Node "${id}" does not exist.`,
      })),
    );
  }
  const nodes = uniqueNodes(nodesRaw.filter((node): node is GraphNode => node !== undefined));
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
  const mergedPairKeys = new Set(pairKeysForIds(sourceIds));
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

  emitEvent(ctx, 'node:merged', {
    mergedNode,
    mergedNodeIds: [...absorbedIds],
  });

  return { record, node: mergedNode };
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

  const collections = await vectorCollections(ctx);
  const { canonicalId, absorbedIds, snapshot } = record;

  const { edges: currentIncident } = await ctx.storage.getNeighbors(
    { nodeIds: [canonicalId], direction: 'both' },
    ctx.processingContext,
  );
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
  await ctx.storage.deleteNodes([canonicalId], { cascade: true }, ctx.processingContext);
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
  await ctx.storage.upsertEdges(snapshot.edges, ctx.processingContext);
  for (const relationship of snapshot.edges) {
    emitEvent(ctx, 'relationship:created', { relationship });
  }

  await deleteVectorsForIds(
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
  for (const key of pairKeysForIds(resolvedIds)) {
    if (state.rejectedPairKeys.has(key)) {
      return {
        accepted: false,
        reason: 'This pair was rejected manually and will not be proposed again.',
      };
    }
  }

  const candidateId = pairKeysForIds(resolvedIds)[0]!;
  if (
    state.reviewCandidates.some(
      (candidate) => candidate.id === candidateId,
    )
  ) {
    return {
      accepted: false,
      reason: 'An identical candidate is already pending review.',
    };
  }

  const candidate: EntityMergeReviewCandidate = {
    id: candidateId,
    sourceIds: resolvedIds,
    suggestedCanonicalId: input.suggestedCanonicalId,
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
  const candidate = state.reviewCandidates.find((item) => item.id === candidateId);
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
  await saveIdentityState(ctx, state);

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
  const candidate = state.reviewCandidates.find((item) => item.id === candidateId);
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

export function parseEntityIdentityMetadata(value: unknown): EntityIdentityState {
  return parseEntityIdentityState(value);
}

export { emptyEntityIdentityState };