import type { BuiltAnalyticsGraph } from '../analytics-graph.js';

export function edgePairKey(
  left: string,
  right: string,
  directed: boolean,
): string {
  if (directed) {
    return `${left}\0${right}`;
  }
  return left < right ? `${left}\0${right}` : `${right}\0${left}`;
}

export function uniqueSimpleEdgeCount(graph: BuiltAnalyticsGraph): number {
  const nodes = new Set(graph.nodeIds);
  const seen = new Set<string>();
  for (const edge of graph.edges) {
    if (!nodes.has(edge.source) || !nodes.has(edge.target)) {
      continue;
    }
    seen.add(edgePairKey(edge.source, edge.target, graph.directed));
  }
  return seen.size;
}

export function undirectedAdjacency(
  graph: BuiltAnalyticsGraph,
): Map<string, Map<string, number>> {
  const adjacency = new Map<string, Map<string, number>>();
  for (const id of graph.nodeIds) {
    adjacency.set(id, new Map());
  }

  const add = (from: string, to: string, weight: number): void => {
    if (from === to) {
      return;
    }
    const bucket = adjacency.get(from);
    if (bucket === undefined) {
      return;
    }
    const existing = bucket.get(to);
    if (existing === undefined || weight > existing) {
      bucket.set(to, weight);
    }
  };

  for (const id of graph.nodeIds) {
    for (const edge of graph.outNeighbors.get(id) ?? []) {
      add(id, edge.target, edge.weight);
      add(edge.target, id, edge.weight);
    }
  }
  return adjacency;
}

export function neighborSet(
  adjacency: ReadonlyMap<string, ReadonlyMap<string, number>>,
  nodeId: string,
): ReadonlySet<string> {
  const bucket = adjacency.get(nodeId);
  if (bucket === undefined) {
    return new Set();
  }
  return new Set(bucket.keys());
}

export function areAdjacent(
  adjacency: ReadonlyMap<string, ReadonlyMap<string, number>>,
  left: string,
  right: string,
): boolean {
  return adjacency.get(left)?.has(right) === true;
}
