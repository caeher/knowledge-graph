import {
  KnowledgeGraphValidationError,
  assertBatchSizeWithinLimit,
  supports,
  type GraphStorageDeleteNodesOptions,
  type GraphStorageProvider,
  type KnowledgeGraphLimits,
  type ProcessingContext,
  type VectorStorageProvider,
} from '@knowledge-graph/contracts';
import type {
  KnowledgeGraphEventMap,
  KnowledgeGraphEventName,
} from '@knowledge-graph/event-system';
import type { EventBus } from '@knowledge-graph/event-system';
import {
  GraphTypeRegistryError,
  deriveEdgeId,
  normalizeEdgeInput,
  normalizeNodeInput,
  type EdgeInput,
  type GraphEdge,
  type GraphNode,
  type GraphTypeRegistry,
  type NodeInput,
} from '@knowledge-graph/graph-model';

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
  readonly eventBuffer: GraphEventBuffer;
  readonly vectorCollections: readonly string[];
  readonly processingContext: ProcessingContext;
}

function emitEvent<K extends KnowledgeGraphEventName>(
  ctx: ManualGraphServiceContext,
  type: K,
  payload: KnowledgeGraphEventMap[K],
): void {
  ctx.eventBuffer.emit(ctx.events, type, payload);
}

function graphNodeToInput(node: GraphNode): NodeInput {
  const base: NodeInput = {
    id: node.id,
    type: node.type,
    label: node.label,
    aliases: [...node.aliases],
    weight: node.weight,
    properties: { ...node.properties },
    metadata: { ...node.metadata },
    provenance: [...node.provenance],
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
  };
  if (node.content !== undefined) {
    return { ...base, content: node.content };
  }
  return base;
}

function normalizeTypeRegistryError(error: unknown): never {
  if (error instanceof GraphTypeRegistryError) {
    throw new KnowledgeGraphValidationError([
      { path: 'type', reason: error.message },
    ]);
  }
  throw error;
}

async function resolveEdgeId(input: ManualEdgeInput): Promise<string> {
  if (input.id !== undefined) {
    return input.id;
  }
  if (input.directed === undefined) {
    return deriveEdgeId({
      sourceId: input.source,
      targetId: input.target,
      type: input.type,
    });
  }
  return deriveEdgeId({
    sourceId: input.source,
    targetId: input.target,
    type: input.type,
    directed: input.directed,
  });
}

function normalizeEdgeFromInput(edgeInput: EdgeInput): GraphEdge {
  if (edgeInput.directed === undefined) {
    return normalizeEdgeInput(edgeInput);
  }
  return normalizeEdgeInput({ ...edgeInput, directed: edgeInput.directed });
}

async function prepareEdgeInput(
  ctx: ManualGraphServiceContext,
  input: ManualEdgeInput,
): Promise<EdgeInput> {
  const id = await resolveEdgeId(input);
  return {
    ...input,
    id,
    provenance: withManualProvenance(input.provenance),
  };
}

async function loadNodeTypesForEdgeValidation(
  ctx: ManualGraphServiceContext,
  endpoints: readonly string[],
): Promise<Map<string, string>> {
  const nodes = await ctx.storage.getNodes(endpoints, ctx.processingContext);
  const typeById = new Map<string, string>();
  for (const [index, node] of nodes.entries()) {
    const id = endpoints[index];
    if (id !== undefined && node !== undefined) {
      typeById.set(id, node.type);
    }
  }
  return typeById;
}

async function assertEdgeEndpointsExist(
  ctx: ManualGraphServiceContext,
  source: string,
  target: string,
): Promise<void> {
  const [sourceNode, targetNode] = await ctx.storage.getNodes(
    [source, target],
    ctx.processingContext,
  );
  const issues = [];
  if (sourceNode === undefined) {
    issues.push({
      path: 'source',
      reason: `Node "${source}" does not exist.`,
    });
  }
  if (targetNode === undefined) {
    issues.push({
      path: 'target',
      reason: `Node "${target}" does not exist.`,
    });
  }
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }
}

async function validateEdge(
  ctx: ManualGraphServiceContext,
  edge: ManualEdgeInput,
): Promise<void> {
  await assertEdgeEndpointsExist(ctx, edge.source, edge.target);
  const typeById = await loadNodeTypesForEdgeValidation(ctx, [
    edge.source,
    edge.target,
  ]);
  const validationContext = {
    resolveNodeType(nodeId: string): string | undefined {
      return typeById.get(nodeId);
    },
  };
  try {
    ctx.types.assertValidEdge(edge, validationContext);
  } catch (error) {
    normalizeTypeRegistryError(error);
  }
}

function deleteOptionsForNodeRemove(
  storage: GraphStorageProvider,
): GraphStorageDeleteNodesOptions | undefined {
  if (supports(storage, 'cascade-delete')) {
    return undefined;
  }
  return { cascade: true };
}

export async function manualAddNode(
  ctx: ManualGraphServiceContext,
  input: NodeInput,
): Promise<GraphNode> {
  const [existing] = await ctx.storage.getNodes(
    [input.id],
    ctx.processingContext,
  );
  if (existing !== undefined) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'id',
        reason: `Node "${input.id}" already exists. Use upsert to replace it.`,
      },
    ]);
  }

  try {
    ctx.types.assertValidNode(input);
  } catch (error) {
    normalizeTypeRegistryError(error);
  }

  const nodeInput: NodeInput = {
    ...input,
    provenance: withManualProvenance(input.provenance),
  };
  const node = normalizeNodeInput(nodeInput);
  await ctx.storage.upsertNodes([nodeInput], ctx.processingContext);
  emitEvent(ctx, 'node:created', { node });
  return node;
}

export async function manualAddManyNodes(
  ctx: ManualGraphServiceContext,
  inputs: readonly NodeInput[],
): Promise<readonly GraphNode[]> {
  assertBatchSizeWithinLimit(inputs.length, ctx.limits);
  const results: GraphNode[] = [];
  for (const input of inputs) {
    results.push(await manualAddNode(ctx, input));
  }
  return results;
}

export async function manualUpsertNode(
  ctx: ManualGraphServiceContext,
  input: NodeInput,
): Promise<GraphNode> {
  try {
    ctx.types.assertValidNode(input);
  } catch (error) {
    normalizeTypeRegistryError(error);
  }

  const [existing] = await ctx.storage.getNodes(
    [input.id],
    ctx.processingContext,
  );
  const nodeInput: NodeInput = {
    ...input,
    provenance: withManualProvenance(input.provenance),
  };
  const node = normalizeNodeInput(nodeInput);
  await ctx.storage.upsertNodes([nodeInput], ctx.processingContext);
  if (existing === undefined) {
    emitEvent(ctx, 'node:created', { node });
  } else {
    emitEvent(ctx, 'node:updated', { node });
  }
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
  const node = await manualGetNode(ctx, id);
  return node !== undefined;
}

export async function manualUpdateNode(
  ctx: ManualGraphServiceContext,
  id: string,
  patch: Partial<Omit<NodeInput, 'id'>>,
): Promise<GraphNode> {
  const [existing] = await ctx.storage.getNodes([id], ctx.processingContext);
  if (existing === undefined) {
    throw new KnowledgeGraphValidationError([
      { path: 'id', reason: `Node "${id}" does not exist.` },
    ]);
  }

  const merged = graphNodeToInput(existing);
  const nodeInput: NodeInput = {
    ...merged,
    ...patch,
    id,
    provenance: withManualProvenance(patch.provenance ?? merged.provenance),
  };

  try {
    ctx.types.assertValidNode(nodeInput);
  } catch (error) {
    normalizeTypeRegistryError(error);
  }

  const node = normalizeNodeInput(nodeInput);
  await ctx.storage.upsertNodes([nodeInput], ctx.processingContext);
  emitEvent(ctx, 'node:updated', { node });
  return node;
}

export async function manualRemoveNode(
  ctx: ManualGraphServiceContext,
  id: string,
): Promise<boolean> {
  const [existing] = await ctx.storage.getNodes([id], ctx.processingContext);
  if (existing === undefined) {
    return false;
  }

  const deleteOptions = deleteOptionsForNodeRemove(ctx.storage);
  await ctx.storage.deleteNodes([id], deleteOptions, ctx.processingContext);
  await deleteVectorsForNodeIds(
    ctx.vectorStorage,
    [...DEFAULT_NODE_VECTOR_COLLECTIONS, ...ctx.vectorCollections],
    [id],
    ctx.processingContext,
  );
  emitEvent(ctx, 'node:removed', { nodeId: id, previous: existing });
  return true;
}

export async function manualAddEdge(
  ctx: ManualGraphServiceContext,
  input: ManualEdgeInput,
): Promise<GraphEdge> {
  await validateEdge(ctx, input);
  const edgeInput = await prepareEdgeInput(ctx, input);
  const [existing] = await ctx.storage.getEdges(
    [edgeInput.id],
    ctx.processingContext,
  );
  if (existing !== undefined) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'id',
        reason: `Relationship "${edgeInput.id}" already exists. Use upsert to replace it.`,
      },
    ]);
  }

  const resolvedDirected = ctx.types.resolveEdgeDirected(
    edgeInput.type,
    edgeInput.directed,
  );
  const persisted: EdgeInput =
    resolvedDirected === undefined
      ? edgeInput
      : { ...edgeInput, directed: resolvedDirected };
  const normalized = normalizeEdgeFromInput(persisted);
  await ctx.storage.upsertEdges([persisted], ctx.processingContext);
  emitEvent(ctx, 'relationship:created', { relationship: normalized });
  return normalized;
}

export async function manualAddManyEdges(
  ctx: ManualGraphServiceContext,
  inputs: readonly ManualEdgeInput[],
): Promise<readonly GraphEdge[]> {
  assertBatchSizeWithinLimit(inputs.length, ctx.limits);
  const results: GraphEdge[] = [];
  for (const input of inputs) {
    results.push(await manualAddEdge(ctx, input));
  }
  return results;
}

export async function manualUpsertEdge(
  ctx: ManualGraphServiceContext,
  input: ManualEdgeInput,
): Promise<GraphEdge> {
  await validateEdge(ctx, input);
  const edgeInput = await prepareEdgeInput(ctx, input);
  const [existing] = await ctx.storage.getEdges(
    [edgeInput.id],
    ctx.processingContext,
  );
  const resolvedDirected = ctx.types.resolveEdgeDirected(
    edgeInput.type,
    edgeInput.directed,
  );
  const persisted: EdgeInput =
    resolvedDirected === undefined
      ? edgeInput
      : { ...edgeInput, directed: resolvedDirected };
  const normalized = normalizeEdgeFromInput(persisted);
  await ctx.storage.upsertEdges([persisted], ctx.processingContext);
  if (existing === undefined) {
    emitEvent(ctx, 'relationship:created', { relationship: normalized });
  } else {
    emitEvent(ctx, 'relationship:updated', { relationship: normalized });
  }
  return normalized;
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
  const edge = await manualGetEdge(ctx, id);
  return edge !== undefined;
}

export async function manualUpdateEdge(
  ctx: ManualGraphServiceContext,
  id: string,
  patch: Partial<Omit<ManualEdgeInput, 'id' | 'source' | 'target'>>,
): Promise<GraphEdge> {
  const [existing] = await ctx.storage.getEdges([id], ctx.processingContext);
  if (existing === undefined) {
    throw new KnowledgeGraphValidationError([
      { path: 'id', reason: `Relationship "${id}" does not exist.` },
    ]);
  }

  const merged: ManualEdgeInput = {
    id: existing.id,
    source: existing.source,
    target: existing.target,
    type: patch.type ?? existing.type,
    directed: patch.directed ?? existing.directed,
    weight: patch.weight ?? existing.weight,
    confidence: patch.confidence ?? existing.confidence,
    properties: patch.properties ?? { ...existing.properties },
    metadata: patch.metadata ?? { ...existing.metadata },
    provenance: patch.provenance ?? [...existing.provenance],
    createdAt: existing.createdAt,
    ...(patch.updatedAt === undefined ? {} : { updatedAt: patch.updatedAt }),
  };

  await validateEdge(ctx, merged);
  const edgeInput = await prepareEdgeInput(ctx, merged);
  const resolvedDirected = ctx.types.resolveEdgeDirected(
    edgeInput.type,
    edgeInput.directed,
  );
  const persisted: EdgeInput =
    resolvedDirected === undefined
      ? edgeInput
      : { ...edgeInput, directed: resolvedDirected };
  const normalized = normalizeEdgeFromInput(persisted);
  await ctx.storage.upsertEdges([persisted], ctx.processingContext);
  emitEvent(ctx, 'relationship:updated', { relationship: normalized });
  return normalized;
}

export async function manualRemoveEdge(
  ctx: ManualGraphServiceContext,
  id: string,
): Promise<boolean> {
  const [existing] = await ctx.storage.getEdges([id], ctx.processingContext);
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
