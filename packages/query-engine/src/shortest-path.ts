import type { GraphEdge } from '@caeher/knowledge-graph-graph-model';

import { assertNotCancelled } from './assert-not-cancelled.js';
import { loadNodes } from './load-nodes.js';
import { fetchNeighborsBatch } from './neighbor-batch.js';
import type { GraphQuerySource } from './graph-query-source.js';
import { oppositeNodeId } from './neighbor-utils.js';
import type { ShortestPathOptions, ShortestPathResult } from './types.js';

interface PathStep {
  readonly previousId: string;
  readonly edge: GraphEdge;
}

function rebuildPath(
  steps: ReadonlyMap<string, PathStep>,
  fromNodeId: string,
  toNodeId: string,
): ShortestPathResult {
  const nodeIds = [toNodeId];
  const edges: GraphEdge[] = [];
  let current = toNodeId;
  while (current !== fromNodeId) {
    const step = steps.get(current)!;
    edges.push(step.edge);
    nodeIds.push(step.previousId);
    current = step.previousId;
  }
  return { nodeIds: nodeIds.reverse(), edges: edges.reverse() };
}

export async function findShortestPath(
  source: GraphQuerySource,
  options: ShortestPathOptions,
): Promise<ShortestPathResult | null> {
  const signal = options.signal ?? source.signal;
  const { fromNodeId, toNodeId } = options;
  const maxDepth = options.maxDepth ?? Number.MAX_SAFE_INTEGER;
  assertNotCancelled(signal);

  const endpoints = await loadNodes(source, [fromNodeId, toNodeId]);
  if (!endpoints.has(fromNodeId) || !endpoints.has(toNodeId)) {
    return null;
  }
  if (fromNodeId === toNodeId) {
    return { nodeIds: [fromNodeId], edges: [] };
  }

  const visited = new Set([fromNodeId]);
  const steps = new Map<string, PathStep>();
  let frontier = [fromNodeId];
  for (let depth = 0; depth < maxDepth && frontier.length > 0; depth += 1) {
    const { edgesByNodeId } = await fetchNeighborsBatch(source, {
      nodeIds: frontier,
      direction: options.direction,
      edgeTypes: options.edgeTypes,
      edgeFilter: options.edgeFilter,
      signal,
    });
    const next: string[] = [];
    for (const nodeId of frontier) {
      for (const edge of edgesByNodeId.get(nodeId) ?? []) {
        const nextId = oppositeNodeId(edge, nodeId);
        if (nextId === undefined || visited.has(nextId)) {
          continue;
        }
        visited.add(nextId);
        steps.set(nextId, { previousId: nodeId, edge });
        if (nextId === toNodeId) {
          return rebuildPath(steps, fromNodeId, toNodeId);
        }
        next.push(nextId);
      }
    }
    frontier = next;
  }
  return null;
}
