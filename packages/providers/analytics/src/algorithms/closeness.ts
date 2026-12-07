import type { BuiltAnalyticsGraph } from '../analytics-graph.js';

import { buildCostAdjacency, dijkstraDistances } from './shortest-paths.js';

/**
 * Cercanía de Wasserman-Faust sobre distancias entrantes, como NetworkX.
 * Un nodo aislado vale 0.
 */
export function closenessCentrality(
  graph: BuiltAnalyticsGraph,
): Map<string, number> {
  const adjacency = buildCostAdjacency(graph, graph.directed ? 'in' : 'out');
  const n = graph.nodeIds.length;
  const values = new Map<string, number>();
  for (const id of graph.nodeIds) {
    const distances = dijkstraDistances(adjacency, id);
    const reachable = distances.size - 1;
    let sum = 0;
    for (const distance of distances.values()) {
      sum += distance;
    }
    values.set(id, sum === 0 ? 0 : (reachable / sum) * (reachable / (n - 1)));
  }
  return values;
}
