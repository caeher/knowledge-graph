import type {
  GraphStorageTraversalQuery,
  GraphStorageTraversalStep,
} from '@knowledge-graph/contracts';
import type { GraphEdge } from '@knowledge-graph/graph-model';

import { assertNotCancelled } from './assert-not-cancelled.js';
import { fetchNeighborsBatch } from './neighbor-batch.js';
import type { GraphQuerySource } from './graph-query-source.js';
import { edgeDirectionMatches, oppositeNodeId } from './neighbor-utils.js';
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
  const queue: QueueItem[] = options.startNodeIds.map((nodeId) => ({
    nodeId,
    depth: 0,
  }));
  let steps = 0;
  let distinctNodes = 0;

  while (queue.length > 0 && steps < limits.maxSteps) {
    assertNotCancelled(limits.signal);
    const prefixDepth = queue[0]?.depth;
    if (prefixDepth === undefined) {
      break;
    }
    const batchNodeIds: string[] = [];
    for (const item of queue) {
      if (item.depth !== prefixDepth) {
        break;
      }
      if (!batchNodeIds.includes(item.nodeId)) {
        batchNodeIds.push(item.nodeId);
      }
    }
    const neighborCache = new Map<string, readonly GraphEdge[]>();
    if (batchNodeIds.length > 0 && prefixDepth < limits.maxDepth) {
      const batch = await fetchNeighborsBatch(source, {
        nodeIds: batchNodeIds,
        direction: limits.direction,
        edgeTypes: options.edgeTypes,
        signal: limits.signal,
      });
      for (const nodeId of batchNodeIds) {
        const edges = batch.edges.filter((edge) =>
          edgeDirectionMatches(edge, nodeId, limits.direction),
        );
        neighborCache.set(nodeId, edges);
      }
    }

    while (queue.length > 0 && queue[0]?.depth === prefixDepth) {
      const current = queue.shift();
      if (current === undefined) {
        break;
      }
      if (
        !visitedNodes.has(current.nodeId) &&
        current.depth <= limits.maxDepth &&
        distinctNodes < limits.maxVisitedNodes
      ) {
        visitedNodes.add(current.nodeId);
        const node = await source.getNode(current.nodeId);
        if (node !== undefined) {
          yield { kind: 'node', node, depth: current.depth };
          steps += 1;
          distinctNodes += 1;
        }
      }
      if (current.depth >= limits.maxDepth) {
        continue;
      }
      const pendingEdges = neighborCache.get(current.nodeId) ?? [];
      for (const edge of pendingEdges) {
        if (visitedEdges.has(edge.id)) {
          continue;
        }
        if (
          steps >= limits.maxSteps ||
          distinctNodes >= limits.maxVisitedNodes
        ) {
          return;
        }
        visitedEdges.add(edge.id);
        yield { kind: 'edge', edge, depth: current.depth + 1 };
        steps += 1;
        const nextNodeId = oppositeNodeId(edge, current.nodeId);
        if (nextNodeId !== undefined) {
          queue.push({ nodeId: nextNodeId, depth: current.depth + 1 });
        }
        if (steps >= limits.maxSteps) {
          return;
        }
      }
    }
  }
}

async function* traverseGenericDfs(
  source: GraphQuerySource,
  options: GraphTraversalOptions,
): AsyncGenerator<GraphStorageTraversalStep> {
  const limits = resolveTraversalLimits(source, options);
  const visitedNodes = new Set<string>();
  const visitedEdges = new Set<string>();
  const stack: QueueItem[] = [...options.startNodeIds]
    .reverse()
    .map((nodeId) => ({ nodeId, depth: 0 }));
  let steps = 0;
  let distinctNodes = 0;
  const neighborCache = new Map<string, readonly GraphEdge[]>();

  while (stack.length > 0 && steps < limits.maxSteps) {
    assertNotCancelled(limits.signal);
    const topDepth = stack[stack.length - 1]?.depth;
    if (topDepth === undefined) {
      break;
    }
    const batchNodeIds: string[] = [];
    for (let index = stack.length - 1; index >= 0; index -= 1) {
      const item = stack[index];
      if (item === undefined || item.depth !== topDepth) {
        break;
      }
      if (!batchNodeIds.includes(item.nodeId)) {
        batchNodeIds.push(item.nodeId);
      }
    }
    const missing = batchNodeIds.filter((nodeId) => !neighborCache.has(nodeId));
    if (missing.length > 0 && topDepth < limits.maxDepth) {
      const batch = await fetchNeighborsBatch(source, {
        nodeIds: missing,
        direction: limits.direction,
        edgeTypes: options.edgeTypes,
        signal: limits.signal,
      });
      for (const nodeId of missing) {
        const edges = batch.edges.filter((edge) =>
          edgeDirectionMatches(edge, nodeId, limits.direction),
        );
        neighborCache.set(nodeId, edges);
      }
    }

    const current = stack.pop();
    if (current === undefined) {
      break;
    }
    if (
      !visitedNodes.has(current.nodeId) &&
      current.depth <= limits.maxDepth &&
      distinctNodes < limits.maxVisitedNodes
    ) {
      visitedNodes.add(current.nodeId);
      const node = await source.getNode(current.nodeId);
      if (node !== undefined) {
        yield { kind: 'node', node, depth: current.depth };
        steps += 1;
        distinctNodes += 1;
      }
    }
    if (current.depth >= limits.maxDepth) {
      continue;
    }
    const pendingEdges = neighborCache.get(current.nodeId) ?? [];
    const pushed: string[] = [];
    for (const edge of pendingEdges) {
      if (visitedEdges.has(edge.id)) {
        continue;
      }
      if (steps >= limits.maxSteps || distinctNodes >= limits.maxVisitedNodes) {
        return;
      }
      visitedEdges.add(edge.id);
      yield { kind: 'edge', edge, depth: current.depth + 1 };
      steps += 1;
      const nextNodeId = oppositeNodeId(edge, current.nodeId);
      if (nextNodeId !== undefined && !pushed.includes(nextNodeId)) {
        stack.push({ nodeId: nextNodeId, depth: current.depth + 1 });
        pushed.push(nextNodeId);
      }
      if (steps >= limits.maxSteps) {
        return;
      }
    }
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
