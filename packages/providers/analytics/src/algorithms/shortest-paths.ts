import type { BuiltAnalyticsGraph } from '../analytics-graph.js';
import { isUsablePathCost, resolvePathCost } from '../path-cost.js';

import { MinHeap } from './min-heap.js';

/** Vecino → coste de llegar a él; entre relaciones paralelas, la más barata. */
export type CostAdjacency = ReadonlyMap<string, ReadonlyMap<string, number>>;

/**
 * Costes de recorrido. El peso expresa afinidad, así que la distancia es su
 * inverso: una relación fuerte acerca a sus extremos.
 */
export function buildCostAdjacency(
  graph: BuiltAnalyticsGraph,
  direction: 'out' | 'in' = 'out',
): CostAdjacency {
  const neighbors =
    direction === 'out' ? graph.outNeighbors : graph.inNeighbors;
  const costOf = resolvePathCost('reciprocal');
  return new Map(
    graph.nodeIds.map((id) => {
      const costs = new Map<string, number>();
      for (const edge of neighbors.get(id) ?? []) {
        const cost = graph.useWeight ? costOf(edge.weight) : 1;
        if (
          edge.target !== id &&
          isUsablePathCost(cost) &&
          cost < (costs.get(edge.target) ?? Number.POSITIVE_INFINITY)
        ) {
          costs.set(edge.target, cost);
        }
      }
      return [id, costs];
    }),
  );
}

/** Distancias desde `sourceId`; omite los nodos inalcanzables. */
export function dijkstraDistances(
  adjacency: CostAdjacency,
  sourceId: string,
): Map<string, number> {
  const distances = new Map<string, number>([[sourceId, 0]]);
  const settled = new Set<string>();
  const heap = new MinHeap<string>();
  heap.push(0, sourceId);
  for (let entry = heap.pop(); entry !== undefined; entry = heap.pop()) {
    if (settled.has(entry.value)) {
      continue;
    }
    settled.add(entry.value);
    for (const [target, cost] of adjacency.get(entry.value) ?? []) {
      const next = entry.priority + cost;
      if (next < (distances.get(target) ?? Number.POSITIVE_INFINITY)) {
        distances.set(target, next);
        heap.push(next, target);
      }
    }
  }
  return distances;
}
