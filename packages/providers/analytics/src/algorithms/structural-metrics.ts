import type { BuiltAnalyticsGraph } from '../analytics-graph.js';
import type { StructuralMetrics } from '../structural-types.js';

import { uniqueSimpleEdgeCount, undirectedAdjacency } from './adjacency.js';

function sortComponents(
  groups: ReadonlyMap<number, string[]>,
): readonly (readonly string[])[] {
  return [...groups.values()]
    .map((members) =>
      [...members].sort((left, right) => left.localeCompare(right)),
    )
    .sort((left, right) => (left[0] ?? '').localeCompare(right[0] ?? ''));
}

function enqueueComponent(
  nodeId: string,
  label: number,
  visited: Set<string>,
  labels: Map<string, number>,
  queue: string[],
): void {
  if (visited.has(nodeId)) {
    return;
  }
  visited.add(nodeId);
  labels.set(nodeId, label);
  queue.push(nodeId);
}

export function weaklyConnectedComponents(
  graph: BuiltAnalyticsGraph,
): Map<string, number> {
  const labels = new Map<string, number>();
  const visited = new Set<string>();
  let next = 0;

  for (const start of graph.nodeIds) {
    if (visited.has(start)) {
      continue;
    }
    const label = next;
    next += 1;
    const queue = [start];
    visited.add(start);
    labels.set(start, label);
    let head = 0;
    while (head < queue.length) {
      const current = queue[head]!;
      head += 1;
      for (const edge of graph.outNeighbors.get(current) ?? []) {
        enqueueComponent(edge.target, label, visited, labels, queue);
      }
      for (const edge of graph.inNeighbors.get(current) ?? []) {
        enqueueComponent(edge.target, label, visited, labels, queue);
      }
    }
  }
  return labels;
}

export function stronglyConnectedComponents(
  graph: BuiltAnalyticsGraph,
): Map<string, number> {
  if (!graph.directed) {
    return weaklyConnectedComponents(graph);
  }

  const indices = new Map<string, number>();
  const lowlinks = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const labels = new Map<string, number>();
  let index = 0;
  let nextLabel = 0;

  // Pila explícita: una cadena larga desbordaría la recursión.
  const open = (nodeId: string) => {
    indices.set(nodeId, index);
    lowlinks.set(nodeId, index);
    index += 1;
    stack.push(nodeId);
    onStack.add(nodeId);
    return { nodeId, next: 0 };
  };

  for (const root of graph.nodeIds) {
    if (indices.has(root)) {
      continue;
    }
    const frames = [open(root)];
    while (frames.length > 0) {
      const frame = frames.at(-1)!;
      const { nodeId } = frame;
      const neighbor = graph.outNeighbors.get(nodeId)?.[frame.next]?.target;
      frame.next += 1;
      if (neighbor !== undefined) {
        if (!indices.has(neighbor)) {
          frames.push(open(neighbor));
        } else if (onStack.has(neighbor)) {
          lowlinks.set(
            nodeId,
            Math.min(lowlinks.get(nodeId)!, indices.get(neighbor)!),
          );
        }
        continue;
      }
      frames.pop();
      const parent = frames.at(-1)?.nodeId;
      if (parent !== undefined) {
        lowlinks.set(
          parent,
          Math.min(lowlinks.get(parent)!, lowlinks.get(nodeId)!),
        );
      }
      if (lowlinks.get(nodeId) === indices.get(nodeId)) {
        let member: string;
        do {
          member = stack.pop()!;
          onStack.delete(member);
          labels.set(member, nextLabel);
        } while (member !== nodeId);
        nextLabel += 1;
      }
    }
  }
  return labels;
}

function groupedComponents(
  labels: ReadonlyMap<string, number>,
): readonly (readonly string[])[] {
  const groups = new Map<number, string[]>();
  for (const [nodeId, label] of labels) {
    const members = groups.get(label);
    if (members === undefined) {
      groups.set(label, [nodeId]);
      continue;
    }
    members.push(nodeId);
  }
  return sortComponents(groups);
}

export function graphDensity(graph: BuiltAnalyticsGraph): number {
  const n = graph.nodeIds.length;
  if (n <= 1) {
    return 0;
  }
  const m = uniqueSimpleEdgeCount(graph);
  const possible = n * (n - 1);
  return graph.directed ? m / possible : (2 * m) / possible;
}

function maxEdgeWeight(
  adjacency: ReadonlyMap<string, ReadonlyMap<string, number>>,
): number {
  let max = 0;
  for (const bucket of adjacency.values()) {
    for (const weight of bucket.values()) {
      if (weight > max) {
        max = weight;
      }
    }
  }
  return max;
}

export function localClustering(
  graph: BuiltAnalyticsGraph,
  nodeId: string,
  adjacency: ReadonlyMap<
    string,
    ReadonlyMap<string, number>
  > = undirectedAdjacency(graph),
  maxWeight: number = maxEdgeWeight(adjacency) || 1,
): number {
  const neighbors = [...(adjacency.get(nodeId)?.keys() ?? [])];
  const degree = neighbors.length;
  if (degree < 2) {
    return 0;
  }

  if (!graph.useWeight) {
    let links = 0;
    for (let i = 0; i < neighbors.length; i += 1) {
      const left = neighbors[i]!;
      const leftAdj = adjacency.get(left);
      for (let j = i + 1; j < neighbors.length; j += 1) {
        if (leftAdj?.has(neighbors[j]!) === true) {
          links += 1;
        }
      }
    }
    return (2 * links) / (degree * (degree - 1));
  }

  let sum = 0;
  for (let i = 0; i < neighbors.length; i += 1) {
    const left = neighbors[i]!;
    const wLeft = (adjacency.get(nodeId)?.get(left) ?? 0) / maxWeight;
    const leftAdj = adjacency.get(left);
    for (let j = i + 1; j < neighbors.length; j += 1) {
      const right = neighbors[j]!;
      const wAcross = leftAdj?.get(right);
      if (wAcross === undefined) {
        continue;
      }
      const wRight = (adjacency.get(nodeId)?.get(right) ?? 0) / maxWeight;
      sum += Math.cbrt(wLeft * wRight * (wAcross / maxWeight));
    }
  }
  return (2 * sum) / (degree * (degree - 1));
}

export function clusteringCoefficients(
  graph: BuiltAnalyticsGraph,
): Map<string, number> {
  const adjacency = undirectedAdjacency(graph);
  const maxWeight = maxEdgeWeight(adjacency) || 1;
  const values = new Map<string, number>();
  for (const nodeId of graph.nodeIds) {
    values.set(nodeId, localClustering(graph, nodeId, adjacency, maxWeight));
  }
  return values;
}

export function computeStructuralMetricsFromGraph(
  graph: BuiltAnalyticsGraph,
): StructuralMetrics {
  const clusteringMap = clusteringCoefficients(graph);
  const clustering: Record<string, number> = {};
  let clusteringSum = 0;
  for (const nodeId of graph.nodeIds) {
    const value = clusteringMap.get(nodeId) ?? 0;
    clustering[nodeId] = value;
    clusteringSum += value;
  }
  const n = graph.nodeIds.length;
  return {
    nodeCount: n,
    edgeCount: uniqueSimpleEdgeCount(graph),
    density: graphDensity(graph),
    clustering,
    averageClustering: n === 0 ? 0 : clusteringSum / n,
    weaklyConnectedComponents: groupedComponents(
      weaklyConnectedComponents(graph),
    ),
    stronglyConnectedComponents: groupedComponents(
      stronglyConnectedComponents(graph),
    ),
  };
}
