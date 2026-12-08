import {
  compareIds,
  KnowledgeGraphValidationError,
  type CommunityDetectionOptions,
} from '@caeher/knowledge-graph-contracts';

import type { WeightedCommunityGraph } from '../community-graph.js';

/** Su coste crece con `E² · V`; por encima conviene Leiden. */
export const DEFAULT_GIRVAN_NEWMAN_MAX_NODES = 500;

function undirectedKey(left: string, right: string): string {
  return left < right ? `${left}\0${right}` : `${right}\0${left}`;
}

function parseKey(key: string): readonly [string, string] {
  const split = key.indexOf('\0');
  return [key.slice(0, split), key.slice(split + 1)];
}

function cloneAdjacency(
  graph: WeightedCommunityGraph,
): Map<string, Map<string, number>> {
  const adjacency = new Map<string, Map<string, number>>();
  for (const nodeId of graph.nodeIds) {
    adjacency.set(nodeId, new Map());
  }
  for (const [from, neighbors] of graph.neighbors) {
    for (const [to, weight] of neighbors) {
      if (from === to) {
        continue;
      }
      adjacency.get(from)?.set(to, weight);
      adjacency.get(to)?.set(from, weight);
    }
  }
  return adjacency;
}

function componentLabels(
  nodeIds: readonly string[],
  adjacency: Map<string, Map<string, number>>,
): Map<string, number> {
  const labels = new Map<string, number>();
  let next = 0;
  const visited = new Set<string>();
  for (const start of nodeIds) {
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
      for (const neighbor of adjacency.get(current)?.keys() ?? []) {
        if (visited.has(neighbor)) {
          continue;
        }
        visited.add(neighbor);
        labels.set(neighbor, label);
        queue.push(neighbor);
      }
    }
  }
  return labels;
}

function communityCount(labels: Map<string, number>): number {
  return new Set(labels.values()).size;
}

function edgeBetweenness(
  nodeIds: readonly string[],
  adjacency: Map<string, Map<string, number>>,
): Map<string, number> {
  const scores = new Map<string, number>();
  for (const source of nodeIds) {
    const distance = new Map<string, number>([[source, 0]]);
    const sigma = new Map<string, number>([[source, 1]]);
    const parents = new Map<string, string[]>();
    const queue = [source];
    const order: string[] = [];
    let head = 0;
    while (head < queue.length) {
      const current = queue[head]!;
      head += 1;
      order.push(current);
      const currentDistance = distance.get(current)!;
      for (const neighbor of adjacency.get(current)?.keys() ?? []) {
        if (!distance.has(neighbor)) {
          distance.set(neighbor, currentDistance + 1);
          queue.push(neighbor);
        }
        if (distance.get(neighbor) === currentDistance + 1) {
          sigma.set(
            neighbor,
            (sigma.get(neighbor) ?? 0) + (sigma.get(current) ?? 0),
          );
          const list = parents.get(neighbor);
          if (list === undefined) {
            parents.set(neighbor, [current]);
          } else {
            list.push(current);
          }
        }
      }
    }

    const delta = new Map<string, number>();
    for (let index = order.length - 1; index >= 0; index -= 1) {
      const nodeId = order[index]!;
      const nodeDelta = delta.get(nodeId) ?? 0;
      const nodeSigma = sigma.get(nodeId) ?? 1;
      for (const parent of parents.get(nodeId) ?? []) {
        const contribution =
          ((sigma.get(parent) ?? 0) / nodeSigma) * (1 + nodeDelta);
        const key = undirectedKey(parent, nodeId);
        scores.set(key, (scores.get(key) ?? 0) + contribution);
        delta.set(parent, (delta.get(parent) ?? 0) + contribution);
      }
    }
  }

  for (const [key, value] of scores) {
    scores.set(key, value / 2);
  }
  return scores;
}

function highestBetweennessEdge(
  scores: Map<string, number>,
): string | undefined {
  let bestKey: string | undefined;
  let bestScore = -1;
  for (const [key, score] of [...scores.entries()].sort((left, right) =>
    compareIds(left[0], right[0]),
  )) {
    if (score > bestScore) {
      bestScore = score;
      bestKey = key;
    }
  }
  return bestKey;
}

function removeUndirectedEdge(
  adjacency: Map<string, Map<string, number>>,
  left: string,
  right: string,
): void {
  adjacency.get(left)?.delete(right);
  adjacency.get(right)?.delete(left);
}

export function girvanNewman(
  graph: WeightedCommunityGraph,
  options: CommunityDetectionOptions = {},
): Map<string, number> {
  const maxCommunities = options.maxCommunities;
  if (
    maxCommunities === undefined ||
    !Number.isInteger(maxCommunities) ||
    maxCommunities < 1
  ) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'options.maxCommunities',
        reason:
          'girvan-newman requires a positive integer maxCommunities size limit.',
      },
    ]);
  }
  const maxNodes = options.maxNodes ?? DEFAULT_GIRVAN_NEWMAN_MAX_NODES;
  if (graph.nodeIds.length > maxNodes) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'options.maxNodes',
        reason: `girvan-newman is limited to ${String(maxNodes)} nodes and the graph has ${String(graph.nodeIds.length)}. Use leiden or raise maxNodes.`,
      },
    ]);
  }
  if (graph.nodeIds.length === 0) {
    return new Map();
  }

  const adjacency = cloneAdjacency(graph);
  let labels = componentLabels(graph.nodeIds, adjacency);
  while (communityCount(labels) < maxCommunities) {
    const scores = edgeBetweenness(graph.nodeIds, adjacency);
    const edge = highestBetweennessEdge(scores);
    if (edge === undefined) {
      break;
    }
    const [left, right] = parseKey(edge);
    removeUndirectedEdge(adjacency, left, right);
    labels = componentLabels(graph.nodeIds, adjacency);
  }
  return labels;
}
