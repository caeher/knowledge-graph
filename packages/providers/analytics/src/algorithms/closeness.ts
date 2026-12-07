import type { BuiltAnalyticsGraph } from '../analytics-graph.js';

import { dijkstraDistances } from './shortest-paths.js';

function reverseForCloseness(graph: BuiltAnalyticsGraph): BuiltAnalyticsGraph {
  if (!graph.directed) {
    return graph;
  }
  return {
    ...graph,
    outNeighbors: graph.inNeighbors,
    inNeighbors: graph.outNeighbors,
  };
}

export function closenessCentrality(
  graph: BuiltAnalyticsGraph,
): Map<string, number> {
  const traversal = reverseForCloseness(graph);
  const values = new Map<string, number>();
  if (graph.nodeIds.length <= 1) {
    for (const id of graph.nodeIds) {
      values.set(id, 0);
    }
    return values;
  }

  for (const source of traversal.nodeIds) {
    const distances = dijkstraDistances(traversal, source);
    let reachable = 0;
    let sum = 0;
    for (const [nodeId, distance] of distances) {
      if (nodeId === source) {
        continue;
      }
      if (Number.isFinite(distance)) {
        reachable += 1;
        sum += distance;
      }
    }
    if (reachable === 0 || sum === 0) {
      values.set(source, 0);
      continue;
    }
    const n = traversal.nodeIds.length;
    const componentScale = n <= 1 ? 0 : reachable / (n - 1);
    values.set(source, (reachable / sum) * componentScale);
  }
  return values;
}