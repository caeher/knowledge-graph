import type { BuiltAnalyticsGraph } from '../analytics-graph.js';

export function dijkstraDistances(
  graph: BuiltAnalyticsGraph,
  sourceId: string,
): Map<string, number> {
  const distances = new Map<string, number>();
  for (const id of graph.nodeIds) {
    distances.set(id, Number.POSITIVE_INFINITY);
  }
  distances.set(sourceId, 0);

  const visited = new Set<string>();
  while (visited.size < graph.nodeIds.length) {
    let current: string | undefined;
    let best = Number.POSITIVE_INFINITY;
    for (const id of graph.nodeIds) {
      if (visited.has(id)) {
        continue;
      }
      const distance = distances.get(id) ?? Number.POSITIVE_INFINITY;
      if (distance < best) {
        best = distance;
        current = id;
      }
    }
    if (current === undefined || !Number.isFinite(best)) {
      break;
    }
    visited.add(current);
    for (const edge of graph.outNeighbors.get(current) ?? []) {
      const next = best + edge.weight;
      const existing = distances.get(edge.target) ?? Number.POSITIVE_INFINITY;
      if (next < existing) {
        distances.set(edge.target, next);
      }
    }
    if (!graph.directed) {
      for (const edge of graph.inNeighbors.get(current) ?? []) {
        const next = best + edge.weight;
        const existing = distances.get(edge.target) ?? Number.POSITIVE_INFINITY;
        if (next < existing) {
          distances.set(edge.target, next);
        }
      }
    }
  }

  return distances;
}