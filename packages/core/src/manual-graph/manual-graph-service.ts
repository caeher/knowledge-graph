import {
  KnowledgeGraphValidationError,
  assertBatchSizeWithinLimit,
  assertEntityWithinLimits,
  supports,
  type GraphStorageProvider,
  type KnowledgeGraphLimits,
  type ProcessingContext,
  type ValidationIssue,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import type {
  EventBus,
  KnowledgeGraphEventMap,
  KnowledgeGraphEventName,
} from '@caeher/knowledge-graph-event-system';
import {
  GraphModelValidationError,
  GraphTypeRegistryError,
  deriveEdgeId,
  normalizeEdgeInput,
  normalizeNodeInput,
  type EdgeInput,
  type GraphEdge,
  type GraphNode,
  type GraphTypeRegistry,
  type NodeInput,
} from '@caeher/knowledge-graph-graph-model';

import {
  clearPendingVectors,
  recordPendingVectors,
} from '../consistency/vector-journal.js';
import type { ManualEdgeInput } from '../knowledge-graph-types.js';
import type { GraphEventBuffer } from './graph-event-buffer.js';
import { withManualProvenance } from './manual-provenance.js';
import {
  DEFAULT_NODE_VECTOR_COLLECTIONS,
  deleteVectorsForNodeIds,
} from './vector-cleanup.js';

export interface ManualGraphServiceContext {
  readonly storage: GraphStorageProvider;
  readonly vectorStorage: VectorStorageProvider | undefined;
  readonly types: GraphTypeRegistry;
  readonly limits: KnowledgeGraphLimits;
  readonly events: EventBus;
  /** Presente dentro de una transacción: los efectos esperan a confirmarla. */
  readonly eventBuffer: GraphEventBuffer | undefined;
  readonly vectorCollections: readonly string[];
  /** Colecciones del índice vectorial (activa y en reindexación). */
  readonly indexedCollections: (
    ctx: ProcessingContext,
  ) => Promise<readonly string[]>;
  readonly processingContext: ProcessingContext;
}

function emitEvent<K extends KnowledgeGraphEventName>(
  ctx: ManualGraphServiceContext,
  type: K,
  payload: KnowledgeGraphEventMap[K],
): void {
  if (ctx.eventBuffer === undefined) {
    ctx.events.emit(type, payload);
    return;
  }
  ctx.eventBuffer.emit(ctx.events, type, payload);
}

/** Expresa los errores del modelo como errores de validación de la API pública. */
function validated<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof GraphTypeRegistryError) {
      throw new KnowledgeGraphValidationError([
        { path: 'type', reason: error.message },
      ]);
    }
    if (error instanceof GraphModelValidationError) {
      throw new KnowledgeGraphValidationError([
        { path: error.field, reason: error.message },
      ]);
    }
    throw error;
  }
}

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as T;
}

function assertUniqueIds(ids: readonly string[], entity: string): void {
  const seen = new Set<string>();
  const issues: ValidationIssue[] = [];
  for (const [index, id] of ids.entries()) {
    if (seen.has(id)) {
      issues.push({
        path: `[${String(index)}].id`,
        reason: `${entity} "${id}" is repeated in the batch.`,
      });
    }
    seen.add(id);
  }
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }
}

function assertNoneExist(
  existing: readonly (GraphNode | GraphEdge | undefined)[],
  entity: string,
): void {
  const issues = existing
    .filter((item) => item !== undefined)
    .map((item) => ({
      path: 'id',
      reason: `${entity} "${item.id}" already exists. Use upsert to replace it.`,
    }));
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }
}

function buildNode(
  ctx: ManualGraphServiceContext,
  input: NodeInput,
  existing?: GraphNode,
): GraphNode {
  return validated(() => {
    ctx.types.assertValidNode(input);
    assertEntityWithinLimits(input, ctx.limits);
    const now = new Date().toISOString();
    const createdAt = input.createdAt ?? existing?.createdAt ?? now;
    return normalizeNodeInput({
      ...input,
      createdAt,
      updatedAt: input.updatedAt ?? (existing === undefined ? createdAt : now),
      provenance: withManualProvenance(input.provenance),
    });
  });
}

async function buildEdges(
  ctx: ManualGraphServiceContext,
  inputs: readonly ManualEdgeInput[],
): Promise<readonly EdgeInput[]> {
  const endpointIds = [
    ...new Set(inputs.flatMap((input) => [input.source, input.target])),
  ];
  const nodes = await ctx.storage.getNodes(endpointIds, ctx.processingContext);
  const typeById = new Map<string, string>();
  for (const node of nodes) {
    if (node !== undefined) {
      typeById.set(node.id, node.type);
    }
  }

  const issues: ValidationIssue[] = [];
  for (const [index, input] of inputs.entries()) {
    const prefix = inputs.length === 1 ? '' : `[${String(index)}].`;
    for (const end of ['source', 'target'] as const) {
      if (!typeById.has(input[end])) {
        issues.push({
          path: `${prefix}${end}`,
          reason: `Node "${input[end]}" does not exist.`,
        });
      }
    }
  }
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }

  return Promise.all(
    inputs.map(async (input) => {
      validated(() => {
        ctx.types.assertValidEdge(input, {
          resolveNodeType: (nodeId) => typeById.get(nodeId),
        });
        assertEntityWithinLimits(input, ctx.limits);
      });
      // La dirección forma parte de la identidad: se resuelve antes que el id.
      const directed =
        ctx.types.resolveEdgeDirected(input.type, input.directed) ?? true;
      const id =
        input.id ??
        (await deriveEdgeId({
          sourceId: input.source,
          targetId: input.target,
          type: input.type,
          directed,
        }));
      return {
        ...input,
        id,
        directed,
        provenance: withManualProvenance(input.provenance),
      };
    }),
  );
}

function normalizeEdge(input: EdgeInput, existing?: GraphEdge): GraphEdge {
  return validated(() => {
    const now = new Date().toISOString();
    const createdAt = input.createdAt ?? existing?.createdAt ?? now;
    return normalizeEdgeInput({
      ...input,
      createdAt,
      updatedAt: input.updatedAt ?? (existing === undefined ? createdAt : now),
    });
  });
}

export async function manualAddNode(
  ctx: ManualGraphServiceContext,
  input: NodeInput,
): Promise<GraphNode> {
  const [node] = await manualAddManyNodes(ctx, [input]);
  return node!;
}

/** Valida el lote completo y lo escribe en una sola operación. */
export async function manualAddManyNodes(
  ctx: ManualGraphServiceContext,
  inputs: readonly NodeInput[],
): Promise<readonly GraphNode[]> {
  assertBatchSizeWithinLimit(inputs.length, ctx.limits);
  if (inputs.length === 0) {
    return [];
  }
  const ids = inputs.map((input) => input.id);
  assertUniqueIds(ids, 'Node');
  assertNoneExist(
    await ctx.storage.getNodes(ids, ctx.processingContext),
    'Node',
  );
  const nodes = inputs.map((input) => buildNode(ctx, input));
  await ctx.storage.upsertNodes(nodes, ctx.processingContext);
  for (const node of nodes) {
    emitEvent(ctx, 'node:created', { node });
  }
  return nodes;
}

export async function manualUpsertNode(
  ctx: ManualGraphServiceContext,
  input: NodeInput,
): Promise<GraphNode> {
  const existing = await manualGetNode(ctx, input.id);
  const node = buildNode(ctx, input, existing);
  await ctx.storage.upsertNodes([node], ctx.processingContext);
  emitEvent(ctx, existing === undefined ? 'node:created' : 'node:updated', {
    node,
  });
  return node;
}

export async function manualGetNode(
  ctx: ManualGraphServiceContext,
  id: string,
): Promise<GraphNode | undefined> {
  const [node] = await ctx.storage.getNodes([id], ctx.processingContext);
  return node;
}

export async function manualHasNode(
  ctx: ManualGraphServiceContext,
  id: string,
): Promise<boolean> {
  return (await manualGetNode(ctx, id)) !== undefined;
}

export async function manualUpdateNode(
  ctx: ManualGraphServiceContext,
  id: string,
  patch: Partial<Omit<NodeInput, 'id'>>,
): Promise<GraphNode> {
  const existing = await manualGetNode(ctx, id);
  if (existing === undefined) {
    throw new KnowledgeGraphValidationError([
      { path: 'id', reason: `Node "${id}" does not exist.` },
    ]);
  }
  const updatedAt = patch.updatedAt ?? new Date().toISOString();
  const node = buildNode(
    ctx,
    { ...existing, ...withoutUndefined(patch), id, updatedAt },
    existing,
  );
  await ctx.storage.upsertNodes([node], ctx.processingContext);
  emitEvent(ctx, 'node:updated', { node });
  return node;
}

/** El grafo ya cambió: si los vectores fallan, el id queda anotado para reintentarlo. */
async function removeNodeVectors(
  ctx: ManualGraphServiceContext,
  id: string,
): Promise<void> {
  if (ctx.vectorStorage === undefined) {
    return;
  }
  try {
    await deleteNodeVectors(ctx, id);
    await clearPendingVectors(ctx.storage, [id], ctx.processingContext);
  } catch (error) {
    ctx.processingContext.logger.error(
      'Failed to remove node vectors; they were kept pending for graph.repair().',
      { nodeId: id, error },
    );
  }
}

async function deleteNodeVectors(
  ctx: ManualGraphServiceContext,
  id: string,
): Promise<void> {
  await deleteVectorsForNodeIds(
    ctx.vectorStorage,
    [
      ...DEFAULT_NODE_VECTOR_COLLECTIONS,
      ...ctx.vectorCollections,
      ...(await ctx.indexedCollections(ctx.processingContext)),
    ],
    [id],
    ctx.processingContext,
  );
}

export async function manualRemoveNode(
  ctx: ManualGraphServiceContext,
  id: string,
): Promise<boolean> {
  const existing = await manualGetNode(ctx, id);
  if (existing === undefined) {
    return false;
  }

  if (ctx.vectorStorage !== undefined) {
    await recordPendingVectors(ctx.storage, [id], ctx.processingContext);
  }
  const { edges } = await ctx.storage.getNeighbors(
    { nodeIds: [id], direction: 'both' },
    ctx.processingContext,
  );
  if (edges.length > 0 && !supports(ctx.storage, 'cascade-delete')) {
    await ctx.storage.deleteEdges(
      edges.map((edge) => edge.id),
      ctx.processingContext,
    );
  }
  await ctx.storage.deleteNodes([id], { cascade: true }, ctx.processingContext);

  for (const edge of edges) {
    emitEvent(ctx, 'relationship:removed', {
      relationshipId: edge.id,
      previous: edge,
    });
  }
  emitEvent(ctx, 'node:removed', { nodeId: id, previous: existing });

  if (ctx.eventBuffer === undefined) {
    await removeNodeVectors(ctx, id);
    return true;
  }
  // Los vectores no participan en la transacción: se borran tras confirmarla.
  ctx.eventBuffer.defer(() => removeNodeVectors(ctx, id));
  return true;
}

export async function manualAddEdge(
  ctx: ManualGraphServiceContext,
  input: ManualEdgeInput,
): Promise<GraphEdge> {
  const [edge] = await manualAddManyEdges(ctx, [input]);
  return edge!;
}

/** Valida el lote completo y lo escribe en una sola operación. */
export async function manualAddManyEdges(
  ctx: ManualGraphServiceContext,
  inputs: readonly ManualEdgeInput[],
): Promise<readonly GraphEdge[]> {
  assertBatchSizeWithinLimit(inputs.length, ctx.limits);
  if (inputs.length === 0) {
    return [];
  }
  const prepared = await buildEdges(ctx, inputs);
  const ids = prepared.map((edge) => edge.id);
  assertUniqueIds(ids, 'Relationship');
  assertNoneExist(
    await ctx.storage.getEdges(ids, ctx.processingContext),
    'Relationship',
  );
  const edges = prepared.map((edge) => normalizeEdge(edge));
  await ctx.storage.upsertEdges(edges, ctx.processingContext);
  for (const relationship of edges) {
    emitEvent(ctx, 'relationship:created', { relationship });
  }
  return edges;
}

export async function manualUpsertEdge(
  ctx: ManualGraphServiceContext,
  input: ManualEdgeInput,
): Promise<GraphEdge> {
  const [prepared] = await buildEdges(ctx, [input]);
  const existing = await manualGetEdge(ctx, prepared!.id);
  const relationship = normalizeEdge(prepared!, existing);
  await ctx.storage.upsertEdges([relationship], ctx.processingContext);
  emitEvent(
    ctx,
    existing === undefined ? 'relationship:created' : 'relationship:updated',
    { relationship },
  );
  return relationship;
}

export async function manualGetEdge(
  ctx: ManualGraphServiceContext,
  id: string,
): Promise<GraphEdge | undefined> {
  const [edge] = await ctx.storage.getEdges([id], ctx.processingContext);
  return edge;
}

export async function manualHasEdge(
  ctx: ManualGraphServiceContext,
  id: string,
): Promise<boolean> {
  return (await manualGetEdge(ctx, id)) !== undefined;
}

export async function manualUpdateEdge(
  ctx: ManualGraphServiceContext,
  id: string,
  patch: Partial<Omit<ManualEdgeInput, 'id' | 'source' | 'target'>>,
): Promise<GraphEdge> {
  const existing = await manualGetEdge(ctx, id);
  if (existing === undefined) {
    throw new KnowledgeGraphValidationError([
      { path: 'id', reason: `Relationship "${id}" does not exist.` },
    ]);
  }
  const [prepared] = await buildEdges(ctx, [
    {
      ...existing,
      ...withoutUndefined(patch),
      id,
      source: existing.source,
      target: existing.target,
      updatedAt: patch.updatedAt ?? new Date().toISOString(),
    },
  ]);
  const relationship = normalizeEdge(prepared!, existing);
  await ctx.storage.upsertEdges([relationship], ctx.processingContext);
  emitEvent(ctx, 'relationship:updated', { relationship });
  return relationship;
}

export async function manualRemoveEdge(
  ctx: ManualGraphServiceContext,
  id: string,
): Promise<boolean> {
  const existing = await manualGetEdge(ctx, id);
  if (existing === undefined) {
    return false;
  }
  await ctx.storage.deleteEdges([id], ctx.processingContext);
  emitEvent(ctx, 'relationship:removed', {
    relationshipId: id,
    previous: existing,
  });
  return true;
}
