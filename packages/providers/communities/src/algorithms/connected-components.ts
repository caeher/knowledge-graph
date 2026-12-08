import type { CommunityDetectionOptions } from '@caeher/knowledge-graph-contracts';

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

  // Pila explícita: una cadena larga desbordaría la recursión.
  const open = (nodeId: string) => {
    indices.set(nodeId, index);
    lowlinks.set(nodeId, index);
    index += 1;
    stack.push(nodeId);
    onStack.add(nodeId);
    const pending = [...(graph.neighbors.get(nodeId)?.keys() ?? [])].values();
    return { nodeId, pending };
  };
  const lower = (nodeId: string, value: number) => {
    lowlinks.set(nodeId, Math.min(lowlinks.get(nodeId)!, value));
  };

  for (const root of graph.nodeIds) {
    if (indices.has(root)) {
      continue;
    }
    const frames = [open(root)];
    while (frames.length > 0) {
      const { nodeId, pending } = frames.at(-1)!;
      const step = pending.next();
      if (step.done !== true) {
        if (!indices.has(step.value)) {
          frames.push(open(step.value));
        } else if (onStack.has(step.value)) {
          lower(nodeId, indices.get(step.value)!);
        }
        continue;
      }
      frames.pop();
      const parent = frames.at(-1)?.nodeId;
      if (parent !== undefined) {
        lower(parent, lowlinks.get(nodeId)!);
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
