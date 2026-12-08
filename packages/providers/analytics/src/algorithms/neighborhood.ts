import type { BuiltAnalyticsGraph } from '../analytics-graph.js';
import type { NeighborhoodAnalysis } from '../structural-types.js';

import { undirectedAdjacency } from './adjacency.js';
import { localClustering } from './structural-metrics.js';

export function analyzeNeighborhoodFromGraph(
  graph: BuiltAnalyticsGraph,
  nodeId: string,
  hops: number,
): NeighborhoodAnalysis | undefined {
  if (!graph.nodeIds.includes(nodeId)) {
    return undefined;
  }
  const radius = Math.max(0, hops);
  const adjacency = undirectedAdjacency(graph);
  const neighbors = [...(adjacency.get(nodeId)?.keys() ?? [])].sort(
    (left, right) => left.localeCompare(right),
  );

  const reached = new Set<string>();
  if (radius > 0) {
    const distance = new Map<string, number>([[nodeId, 0]]);
    const queue = [nodeId];
    let head = 0;
    while (head < queue.length) {
      const current = queue[head]!;
      head += 1;
      const currentDistance = distance.get(current) ?? 0;
      if (currentDistance >= radius) {
        continue;
      }
      for (const neighbor of adjacency.get(current)?.keys() ?? []) {
        if (distance.has(neighbor)) {
          continue;
        }
        distance.set(neighbor, currentDistance + 1);
        queue.push(neighbor);
        reached.add(neighbor);
      }
    }
  }

  return {
    nodeId,
    hops: radius,
    neighbors,
    degree: neighbors.length,
    clustering: localClustering(graph, nodeId, adjacency),
    reachedNodeIds: [...reached].sort((left, right) =>
      left.localeCompare(right),
    ),
  };
}
