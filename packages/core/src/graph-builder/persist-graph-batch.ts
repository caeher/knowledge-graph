import {
  assertBatchSizeWithinLimit,
  type GraphStorageProvider,
  type KnowledgeGraphLimits,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import type { EventBus } from '@knowledge-graph/event-system';
import {
  normalizeGraphMetadataInput,
  type GraphEdge,
  type GraphNode,
  type Provenance,
} from '@knowledge-graph/graph-model';

import { provenanceFingerprint } from '../relationships/provenance-fingerprint.js';
import {
  graphEdgeFingerprint,
  graphNodeFingerprint,
} from './graph-element-fingerprint.js';

export interface PersistGraphBatchResult {
  readonly nodesUpserted: number;
  readonly nodesUnchanged: number;
  readonly edgesUpserted: number;
  readonly edgesUnchanged: number;
}

export interface PersistGraphBatchDeps {
  readonly storage: GraphStorageProvider;
  readonly events: EventBus;
  readonly limits: KnowledgeGraphLimits;
  readonly ctx: ProcessingContext;
}

function sliceBatches<T>(items: readonly T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size));
  }
  return batches;
}

function mergeProvenance(
  existing: readonly Provenance[],
  incoming: readonly Provenance[],
): Provenance[] {
  const seen = new Set(existing.map((item) => provenanceFingerprint(item)));
  const merged = [...existing];
  for (const item of incoming) {
    const fingerprint = provenanceFingerprint(item);
    if (seen.has(fingerprint)) {
      continue;
    }
    seen.add(fingerprint);
    merged.push(item);
  }
  return merged;
}

function reconcileNode(
  incoming: GraphNode,
  existing: GraphNode | undefined,
  now: string,
): GraphNode {
  if (existing === undefined) {
    return { ...incoming, createdAt: now, updatedAt: now };
  }
  const content = existing.content ?? incoming.content;
  return {
    id: incoming.id,
    type: incoming.type,
    label: incoming.label,
    aliases: [...new Set([...existing.aliases, ...incoming.aliases])].sort(),
    weight: Math.max(existing.weight, incoming.weight),
    properties: incoming.properties,
    metadata: incoming.metadata,
    provenance: mergeProvenance(existing.provenance, incoming.provenance),
    createdAt: existing.createdAt,
    updatedAt: now,
    ...(content === undefined ? {} : { content }),
  };
}

function reconcileEdge(
  incoming: GraphEdge,
  existing: GraphEdge | undefined,
  now: string,
): GraphEdge {
  if (existing === undefined) {
    return { ...incoming, createdAt: now, updatedAt: now };
  }
  return {
    ...incoming,
    provenance: mergeProvenance(existing.provenance, incoming.provenance),
    weight: Math.max(existing.weight, incoming.weight),
    confidence: Math.max(existing.confidence, incoming.confidence),
    createdAt: existing.createdAt,
    updatedAt: now,
  };
}

async function persistNodes(
  deps: PersistGraphBatchDeps,
  nodes: readonly GraphNode[],
  now: string,
): Promise<{ upserted: number; unchanged: number }> {
  if (nodes.length === 0) {
    return { upserted: 0, unchanged: 0 };
  }
  let upserted = 0;
  let unchanged = 0;
  for (const batch of sliceBatches(nodes, deps.limits.maxBatchItems)) {
    deps.ctx.signal.throwIfAborted();
    assertBatchSizeWithinLimit(batch.length, deps.limits);
    const existing = await deps.storage.getNodes(
      batch.map((node) => node.id),
      deps.ctx,
    );
    const toWrite: GraphNode[] = [];
    for (const [index, node] of batch.entries()) {
      const prior = existing[index];
      const next = reconcileNode(node, prior, now);
      if (
        prior !== undefined &&
        graphNodeFingerprint(prior) === graphNodeFingerprint(next)
      ) {
        unchanged += 1;
        continue;
      }
      toWrite.push(next);
      deps.events.emit(prior === undefined ? 'node:created' : 'node:updated', {
        node: next,
      });
    }
    if (toWrite.length > 0) {
      await deps.storage.upsertNodes(toWrite, deps.ctx);
      upserted += toWrite.length;
    }
  }
  return { upserted, unchanged };
}

async function persistEdges(
  deps: PersistGraphBatchDeps,
  edges: readonly GraphEdge[],
  now: string,
): Promise<{ upserted: number; unchanged: number }> {
  if (edges.length === 0) {
    return { upserted: 0, unchanged: 0 };
  }
  let upserted = 0;
  let unchanged = 0;
  for (const batch of sliceBatches(edges, deps.limits.maxBatchItems)) {
    deps.ctx.signal.throwIfAborted();
    assertBatchSizeWithinLimit(batch.length, deps.limits);
    const existing = await deps.storage.getEdges(
      batch.map((edge) => edge.id),
      deps.ctx,
    );
    const toWrite: GraphEdge[] = [];
    for (const [index, edge] of batch.entries()) {
      const prior = existing[index];
      const next = reconcileEdge(edge, prior, now);
      if (
        prior !== undefined &&
        graphEdgeFingerprint(prior) === graphEdgeFingerprint(next)
      ) {
        unchanged += 1;
        continue;
      }
      toWrite.push(next);
      deps.events.emit(
        prior === undefined ? 'relationship:created' : 'relationship:updated',
        { relationship: next },
      );
    }
    if (toWrite.length > 0) {
      await deps.storage.upsertEdges(toWrite, deps.ctx);
      upserted += toWrite.length;
    }
  }
  return { upserted, unchanged };
}

async function persistGraphMetadata(
  deps: PersistGraphBatchDeps,
  now: string,
): Promise<void> {
  const existing = await deps.storage.getGraphMetadata(deps.ctx);
  if (existing !== null) {
    return;
  }
  await deps.storage.upsertGraphMetadata(
    normalizeGraphMetadataInput({ createdAt: now, updatedAt: now }),
    deps.ctx,
  );
}

/** Escribe nodos y relaciones en lotes, omitiendo los que no han cambiado. */
export async function persistGraphBatch(
  deps: PersistGraphBatchDeps,
  graph: { readonly nodes: readonly GraphNode[]; readonly edges: readonly GraphEdge[] },
): Promise<PersistGraphBatchResult> {
  const now = new Date().toISOString();
  await persistGraphMetadata(deps, now);
  const nodes = await persistNodes(deps, graph.nodes, now);
  const edges = await persistEdges(deps, graph.edges, now);
  if (nodes.upserted > 0 || edges.upserted > 0) {
    const metrics = await deps.storage.getMetrics(deps.ctx);
    deps.events.emit('graph:updated', {
      nodeCount: metrics.nodeCount,
      edgeCount: metrics.edgeCount,
      communityCount: metrics.communityCount,
    });
  }
  return {
    nodesUpserted: nodes.upserted,
    nodesUnchanged: nodes.unchanged,
    edgesUpserted: edges.upserted,
    edgesUnchanged: edges.unchanged,
  };
}
