import type { GraphEdge, GraphNode } from '@knowledge-graph/graph-model';

import { assertNotCancelled } from './assert-not-cancelled.js';
import { fetchNeighborsBatch } from './neighbor-batch.js';
import type { GraphQuerySource } from './graph-query-source.js';
import type { NeighborhoodOptions, NeighborhoodResult } from './types.js';

export async function expandNeighborhood(
  source: GraphQuerySource,
  options: NeighborhoodOptions,
): Promise<NeighborhoodResult> {
  const signal = options.signal ?? source.signal;
  const depth = options.depth ?? 1;
  const maxVisitedNodes = options.maxVisitedNodes ?? Number.MAX_SAFE_INTEGER;
  const direction = options.direction ?? 'out';

  if (options.nodeIds.length === 0 || depth <= 0) {
    return { nodes: [], edges: [] };
  }

  const visitedNodes = new Set<string>(options.nodeIds);
  const edgeById = new Map<string, GraphEdge>();
  const nodeById = new Map<string, GraphNode>();

  let frontier = [...options.nodeIds];

  for (const nodeId of options.nodeIds) {
    const node = await source.getNode(nodeId);
    if (node !== undefined) {
      nodeById.set(nodeId, node);
    }
  }

  for (let level = 0; level < depth; level += 1) {
    assertNotCancelled(signal);
    if (frontier.length === 0) {
      break;
    }
    const batch = await fetchNeighborsBatch(source, {
      nodeIds: frontier,
      direction,
      edgeTypes: options.edgeTypes,
      maxNeighborsPerNode: options.maxNeighborsPerNode,
      signal,
    });
    for (const edge of batch.edges) {
      edgeById.set(edge.id, edge);
    }
    const nextFrontier: string[] = [];
    for (const nodeId of batch.nextNodeIds) {
      if (visitedNodes.has(nodeId)) {
        continue;
      }
      if (visitedNodes.size >= maxVisitedNodes) {
        break;
      }
      visitedNodes.add(nodeId);
      nextFrontier.push(nodeId);
      const node = await source.getNode(nodeId);
      if (node !== undefined) {
        nodeById.set(nodeId, node);
      }
    }
    frontier = nextFrontier;
    if (visitedNodes.size >= maxVisitedNodes) {
      break;
    }
  }

  return {
    nodes: [...nodeById.values()],
    edges: [...edgeById.values()],
  };
}
