import type { GraphEdge } from '@caeher/knowledge-graph-graph-model';

import { assertNotCancelled } from './assert-not-cancelled.js';
import { fetchNeighborsBatch } from './neighbor-batch.js';
import type { GraphQuerySource } from './graph-query-source.js';
import { loadNodes } from './load-nodes.js';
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

  const startIds = [...new Set(options.nodeIds)].slice(0, maxVisitedNodes);
  const visitedNodes = new Set<string>(startIds);
  const edgeById = new Map<string, GraphEdge>();
  const nodeById = await loadNodes(source, startIds);

  let frontier = startIds;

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
      edgeFilter: options.edgeFilter,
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
    }
    for (const [id, node] of await loadNodes(source, nextFrontier)) {
      nodeById.set(id, node);
    }
    frontier = nextFrontier;
    if (visitedNodes.size >= maxVisitedNodes) {
      break;
    }
  }

  return {
    nodes: [...nodeById.values()],
    // El límite de nodos puede dejar fuera un extremo.
    edges: [...edgeById.values()].filter(
      (edge) => nodeById.has(edge.source) && nodeById.has(edge.target),
    ),
  };
}
