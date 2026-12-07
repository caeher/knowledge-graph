import type { CommunityDetectionOptions } from '@knowledge-graph/contracts';

import type { WeightedCommunityGraph } from '../community-graph.js';

function incomingAdjacency(
  graph: WeightedCommunityGraph,
): Map<string, readonly string[]> {
  const incoming = new Map<string, string[]>();
  for (const nodeId of graph.nodeIds) {
    incoming.set(nodeId, []);
  }
  for (const [from, neighbors] of graph.neighbors) {
    for (const to of neighbors.keys()) {
      incoming.get(to)?.push(from);
    }
  }
  return incoming;
}

function enqueue(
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

function weakComponents(graph: WeightedCommunityGraph): Map<string, number> {
  const labels = new Map<string, number>();
  let next = 0;
  const visited = new Set<string>();
  const incoming = graph.directed ? incomingAdjacency(graph) : undefined;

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
      const forward = graph.neighbors.get(current) ?? new Map();
      for (const neighbor of forward.keys()) {
        enqueue(neighbor, label, visited, labels, queue);
      }
      if (incoming !== undefined) {
        for (const neighbor of incoming.get(current) ?? []) {
          enqueue(neighbor, label, visited, labels, queue);
        }
      }
    }
  }

  return labels;
}

function strongComponents(graph: WeightedCommunityGraph): Map<string, number> {
  const indices = new Map<string, number>();
  const lowlinks = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const labels = new Map<string, number>();
  let index = 0;
  let nextLabel = 0;

  const neighbors = (nodeId: string): readonly string[] => [
    ...(graph.neighbors.get(nodeId)?.keys() ?? []),
  ];

  function strongConnect(nodeId: string): void {
    indices.set(nodeId, index);
    lowlinks.set(nodeId, index);
    index += 1;
    stack.push(nodeId);
    onStack.add(nodeId);

    for (const neighbor of neighbors(nodeId)) {
      if (!indices.has(neighbor)) {
        strongConnect(neighbor);
        lowlinks.set(
          nodeId,
          Math.min(lowlinks.get(nodeId)!, lowlinks.get(neighbor)!),
        );
      } else if (onStack.has(neighbor)) {
        lowlinks.set(
          nodeId,
          Math.min(lowlinks.get(nodeId)!, indices.get(neighbor)!),
        );
      }
    }

    if (lowlinks.get(nodeId) === indices.get(nodeId)) {
      let member: string | undefined;
      do {
        member = stack.pop();
        if (member === undefined) {
          break;
        }
        onStack.delete(member);
        labels.set(member, nextLabel);
      } while (member !== nodeId);
      nextLabel += 1;
    }
  }

  for (const nodeId of graph.nodeIds) {
    if (!indices.has(nodeId)) {
      strongConnect(nodeId);
    }
  }

  return labels;
}

export function connectedComponents(
  graph: WeightedCommunityGraph,
  options: CommunityDetectionOptions = {},
): Map<string, number> {
  if (graph.nodeIds.length === 0) {
    return new Map();
  }
  const mode = options.componentMode ?? 'weak';
  switch (mode) {
    case 'weak':
      return weakComponents(graph);
    case 'strong':
      return graph.directed ? strongComponents(graph) : weakComponents(graph);
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}
