import type {
  GraphStorageTraversalQuery,
  GraphStorageTraversalStep,
} from '@caeher/knowledge-graph-contracts';
import type { GraphEdge, GraphNode } from '@caeher/knowledge-graph-graph-model';

import { assertNotCancelled } from './assert-not-cancelled.js';
import { loadNodes } from './load-nodes.js';
import { fetchNeighborsBatch } from './neighbor-batch.js';
import type { GraphQuerySource } from './graph-query-source.js';
import { oppositeNodeId } from './neighbor-utils.js';
import type { GraphTraversalOptions } from './types.js';

interface QueueItem {
  readonly nodeId: string;
  readonly depth: number;
}

function resolveTraversalLimits(
  source: GraphQuerySource,
  options: GraphTraversalOptions,
): {
  readonly maxDepth: number;
  readonly maxSteps: number;
  readonly maxVisitedNodes: number;
  readonly direction: NonNullable<GraphTraversalOptions['direction']>;
  readonly signal: AbortSignal;
} {
  const signal = options.signal ?? source.signal;
  return {
    maxDepth: options.maxDepth ?? Number.MAX_SAFE_INTEGER,
    maxSteps: options.maxSteps ?? Number.MAX_SAFE_INTEGER,
    maxVisitedNodes: options.maxVisitedNodes ?? Number.MAX_SAFE_INTEGER,
    direction: options.direction ?? 'out',
    signal,
  };
}

function toStorageQuery(
  options: GraphTraversalOptions,
  limits: ReturnType<typeof resolveTraversalLimits>,
): GraphStorageTraversalQuery {
  return {
    startNodeIds: options.startNodeIds,
    direction: limits.direction,
    edgeTypes: options.edgeTypes,
    maxDepth: limits.maxDepth,
    maxSteps: limits.maxSteps,
  };
}

async function* traverseGenericBfs(
  source: GraphQuerySource,
  options: GraphTraversalOptions,
): AsyncGenerator<GraphStorageTraversalStep> {
  const limits = resolveTraversalLimits(source, options);
  const visitedNodes = new Set<string>();
  const visitedEdges = new Set<string>();
  let level: readonly string[] = options.startNodeIds;
  let steps = 0;
  let distinctNodes = 0;

  for (let depth = 0; level.length > 0; depth += 1) {
    assertNotCancelled(limits.signal);
    // Un nodo ya visitado se expandió a menor profundidad.
    const pending = [...new Set(level)].filter((id) => !visitedNodes.has(id));
    const nodes = await loadNodes(source, pending);
    const { edgesByNodeId } = await fetchNeighborsBatch(source, {
      nodeIds: depth < limits.maxDepth ? pending : [],
      direction: limits.direction,
      edgeTypes: options.edgeTypes,
      signal: limits.signal,
    });

    const next: string[] = [];
    for (const nodeId of pending) {
      if (steps >= limits.maxSteps || distinctNodes >= limits.maxVisitedNodes) {
        return;
      }
      visitedNodes.add(nodeId);
      const node = nodes.get(nodeId);
      if (node !== undefined) {
        yield { kind: 'node', node, depth };
        steps += 1;
        distinctNodes += 1;
      }
      for (const edge of edgesByNodeId.get(nodeId) ?? []) {
        if (visitedEdges.has(edge.id)) {
          continue;
        }
        if (
          steps >= limits.maxSteps ||
          distinctNodes >= limits.maxVisitedNodes
        ) {
          return;
        }
        assertNotCancelled(limits.signal);
        visitedEdges.add(edge.id);
        yield { kind: 'edge', edge, depth: depth + 1 };
        steps += 1;
        const nextNodeId = oppositeNodeId(edge, nodeId);
        if (nextNodeId !== undefined) {
          next.push(nextNodeId);
        }
      }
    }
    level = next;
  }
}

async function* traverseGenericDfs(
  source: GraphQuerySource,
  options: GraphTraversalOptions,
): AsyncGenerator<GraphStorageTraversalStep> {
  const limits = resolveTraversalLimits(source, options);
  const nodes = new Map<string, GraphNode>();
  const edgesByNodeId = new Map<string, readonly GraphEdge[]>();
  /** Menor profundidad a la que se ha expandido cada nodo. */
  const expandedAt = new Map<string, number>();
  const visitedEdges = new Set<string>();
  const stack: QueueItem[] = [...options.startNodeIds]
    .reverse()
    .map((nodeId) => ({ nodeId, depth: 0 }));
  let steps = 0;
  let distinctNodes = 0;

  /** Carga juntos los hermanos que esperan en la cima de la pila. */
  const prefetch = async (depth: number): Promise<void> => {
    const ids = new Set<string>();
    for (let index = stack.length - 1; index >= 0; index -= 1) {
      const item = stack[index]!;
      if (item.depth !== depth) {
        break;
      }
      ids.add(item.nodeId);
    }
    const unexpanded = [...ids].filter((id) => !expandedAt.has(id));
    for (const [id, node] of await loadNodes(
      source,
      unexpanded.filter((id) => !nodes.has(id)),
    )) {
      nodes.set(id, node);
    }
    if (depth < limits.maxDepth) {
      const batch = await fetchNeighborsBatch(source, {
        nodeIds: [...ids].filter((id) => !edgesByNodeId.has(id)),
        direction: limits.direction,
        edgeTypes: options.edgeTypes,
        signal: limits.signal,
      });
      for (const [id, edges] of batch.edgesByNodeId) {
        edgesByNodeId.set(id, edges);
      }
    }
  };

  while (stack.length > 0) {
    assertNotCancelled(limits.signal);
    if (steps >= limits.maxSteps || distinctNodes >= limits.maxVisitedNodes) {
      return;
    }
    const top = stack.at(-1)!;
    const previousDepth = expandedAt.get(top.nodeId);
    // Solo se vuelve a expandir si se llega por un camino más corto.
    if (previousDepth !== undefined && previousDepth <= top.depth) {
      stack.pop();
      continue;
    }
    if (
      (previousDepth === undefined && !nodes.has(top.nodeId)) ||
      (top.depth < limits.maxDepth && !edgesByNodeId.has(top.nodeId))
    ) {
      await prefetch(top.depth);
    }
    stack.pop();
    expandedAt.set(top.nodeId, top.depth);

    const node = nodes.get(top.nodeId);
    if (previousDepth === undefined && node !== undefined) {
      yield { kind: 'node', node, depth: top.depth };
      steps += 1;
      distinctNodes += 1;
    }
    if (top.depth >= limits.maxDepth) {
      continue;
    }
    const children: QueueItem[] = [];
    for (const edge of edgesByNodeId.get(top.nodeId) ?? []) {
      const nextNodeId = oppositeNodeId(edge, top.nodeId);
      if (nextNodeId !== undefined) {
        children.push({ nodeId: nextNodeId, depth: top.depth + 1 });
      }
      if (visitedEdges.has(edge.id)) {
        continue;
      }
      if (steps >= limits.maxSteps || distinctNodes >= limits.maxVisitedNodes) {
        return;
      }
      visitedEdges.add(edge.id);
      yield { kind: 'edge', edge, depth: top.depth + 1 };
      steps += 1;
    }
    stack.push(...children.reverse());
  }
}

export async function* traverseGeneric(
  source: GraphQuerySource,
  options: GraphTraversalOptions,
  order: 'bfs' | 'dfs',
): AsyncGenerator<GraphStorageTraversalStep> {
  if (order === 'bfs') {
    yield* traverseGenericBfs(source, options);
    return;
  }
  yield* traverseGenericDfs(source, options);
}

export async function* traverseWithNativeOrGeneric(
  source: GraphQuerySource,
  options: GraphTraversalOptions,
  order: 'bfs' | 'dfs',
): AsyncGenerator<GraphStorageTraversalStep> {
  const limits = resolveTraversalLimits(source, options);
  if (
    order === 'bfs' &&
    source.supportsNativeTraversal &&
    source.traverseNative !== undefined &&
    options.maxVisitedNodes === undefined
  ) {
    assertNotCancelled(limits.signal);
    for await (const step of source.traverseNative(
      toStorageQuery(options, limits),
    )) {
      assertNotCancelled(limits.signal);
      yield step;
    }
    return;
  }
  yield* traverseGeneric(source, options, order);
}
