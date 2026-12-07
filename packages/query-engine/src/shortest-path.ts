import type { GraphEdge } from '@knowledge-graph/graph-model';

import { assertNotCancelled } from './assert-not-cancelled.js';
import { fetchNeighborsBatch } from './neighbor-batch.js';
import type { GraphQuerySource } from './graph-query-source.js';
import { edgeDirectionMatches, oppositeNodeId } from './neighbor-utils.js';
import type { ShortestPathOptions, ShortestPathResult } from './types.js';

interface BfsPathState {
  readonly nodeId: string;
  readonly depth: number;
  readonly pathNodeIds: readonly string[];
  readonly pathEdges: readonly GraphEdge[];
}

export async function findShortestPath(
  source: GraphQuerySource,
  options: ShortestPathOptions,
): Promise<ShortestPathResult | null> {
  const signal = options.signal ?? source.signal;
  const direction = options.direction ?? 'out';
  const maxDepth = options.maxDepth ?? Number.MAX_SAFE_INTEGER;

  if (options.fromNodeId === options.toNodeId) {
    return { nodeIds: [options.fromNodeId], edges: [] };
  }

  const queue: BfsPathState[] = [
    {
      nodeId: options.fromNodeId,
      depth: 0,
      pathNodeIds: [options.fromNodeId],
      pathEdges: [],
    },
  ];
  const visited = new Set<string>([options.fromNodeId]);

  while (queue.length > 0) {
    assertNotCancelled(signal);
    const prefixDepth = queue[0]?.depth;
    if (prefixDepth === undefined) {
      break;
    }
    const frontierStates: BfsPathState[] = [];
    const frontierNodeIds: string[] = [];
    while (queue.length > 0 && queue[0]?.depth === prefixDepth) {
      const state = queue.shift();
      if (state === undefined) {
        break;
      }
      frontierStates.push(state);
      if (!frontierNodeIds.includes(state.nodeId)) {
        frontierNodeIds.push(state.nodeId);
      }
    }
    if (prefixDepth >= maxDepth) {
      continue;
    }
    const batch = await fetchNeighborsBatch(source, {
      nodeIds: frontierNodeIds,
      direction,
      edgeTypes: options.edgeTypes,
      signal,
    });
    for (const state of frontierStates) {
      const incidentEdges = batch.edges.filter((edge) =>
        edgeDirectionMatches(edge, state.nodeId, direction),
      );
      for (const edge of incidentEdges) {
        const nextNodeId = oppositeNodeId(edge, state.nodeId);
        if (nextNodeId === undefined || visited.has(nextNodeId)) {
          continue;
        }
        const pathNodeIds = [...state.pathNodeIds, nextNodeId];
        const pathEdges = [...state.pathEdges, edge];
        if (nextNodeId === options.toNodeId) {
          return { nodeIds: pathNodeIds, edges: pathEdges };
        }
        visited.add(nextNodeId);
        queue.push({
          nodeId: nextNodeId,
          depth: state.depth + 1,
          pathNodeIds,
          pathEdges,
        });
      }
    }
  }

  return null;
}
