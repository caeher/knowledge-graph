import type { BuiltAnalyticsGraph } from '../analytics-graph.js';
import type {
  LinkPredictionMethod,
  LinkSuggestion,
} from '../structural-types.js';

import {
  areAdjacent,
  neighborSet,
  undirectedAdjacency,
} from './adjacency.js';

const ALL_METHODS: readonly LinkPredictionMethod[] = [
  'common-neighbors',
  'jaccard',
  'adamic-adar',
  'resource-allocation',
];

export function resolveLinkPredictionMethods(
  method: LinkPredictionMethod | undefined,
  methods: readonly LinkPredictionMethod[] | undefined,
): readonly LinkPredictionMethod[] {
  if (methods !== undefined && methods.length > 0) {
    return methods;
  }
  if (method !== undefined) {
    return [method];
  }
  return ALL_METHODS;
}

function intersectionSize(
  left: ReadonlySet<string>,
  right: ReadonlySet<string>,
): number {
  let count = 0;
  const smaller = left.size <= right.size ? left : right;
  const larger = left.size <= right.size ? right : left;
  for (const item of smaller) {
    if (larger.has(item)) {
      count += 1;
    }
  }
  return count;
}

function commonNeighbors(
  left: ReadonlySet<string>,
  right: ReadonlySet<string>,
): string[] {
  const shared: string[] = [];
  const smaller = left.size <= right.size ? left : right;
  const larger = left.size <= right.size ? right : left;
  for (const item of smaller) {
    if (larger.has(item)) {
      shared.push(item);
    }
  }
  return shared;
}

export function scoreLinkPair(
  method: LinkPredictionMethod,
  leftNeighbors: ReadonlySet<string>,
  rightNeighbors: ReadonlySet<string>,
  adjacency: ReadonlyMap<string, ReadonlyMap<string, number>>,
): number {
  switch (method) {
    case 'common-neighbors':
      return intersectionSize(leftNeighbors, rightNeighbors);
    case 'jaccard': {
      const shared = intersectionSize(leftNeighbors, rightNeighbors);
      const union = leftNeighbors.size + rightNeighbors.size - shared;
      return union === 0 ? 0 : shared / union;
    }
    case 'adamic-adar': {
      let score = 0;
      for (const nodeId of commonNeighbors(leftNeighbors, rightNeighbors)) {
        const degree = adjacency.get(nodeId)?.size ?? 0;
        if (degree > 1) {
          score += 1 / Math.log(degree);
        }
      }
      return score;
    }
    case 'resource-allocation': {
      let score = 0;
      for (const nodeId of commonNeighbors(leftNeighbors, rightNeighbors)) {
        const degree = adjacency.get(nodeId)?.size ?? 0;
        if (degree > 0) {
          score += 1 / degree;
        }
      }
      return score;
    }
    default: {
      const _exhaustive: never = method;
      return _exhaustive;
    }
  }
}

/**
 * Pares no adyacentes a distancia ≤ `hops`. No recorre el producto cartesiano.
 */
export function nearbyNonAdjacentPairs(
  graph: BuiltAnalyticsGraph,
  hops: number,
  adjacency: ReadonlyMap<string, ReadonlyMap<string, number>>,
): readonly (readonly [string, string])[] {
  if (hops < 2) {
    return [];
  }
  const pairs: (readonly [string, string])[] = [];
  const seen = new Set<string>();

  for (const start of graph.nodeIds) {
    const distance = new Map<string, number>([[start, 0]]);
    const queue = [start];
    let head = 0;
    while (head < queue.length) {
      const current = queue[head]!;
      head += 1;
      const currentDistance = distance.get(current) ?? 0;
      if (currentDistance >= hops) {
        continue;
      }
      for (const neighbor of adjacency.get(current)?.keys() ?? []) {
        if (distance.has(neighbor)) {
          continue;
        }
        distance.set(neighbor, currentDistance + 1);
        queue.push(neighbor);
      }
    }

    for (const [nodeId, hopsAway] of distance) {
      if (nodeId <= start || hopsAway < 2) {
        continue;
      }
      if (areAdjacent(adjacency, start, nodeId)) {
        continue;
      }
      const key = `${start}\0${nodeId}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      pairs.push([start, nodeId]);
    }
  }

  return pairs;
}

export function predictLinksFromGraph(
  graph: BuiltAnalyticsGraph,
  methods: readonly LinkPredictionMethod[],
  hops: number,
  limit: number | undefined,
): LinkSuggestion[] {
  const adjacency = undirectedAdjacency(graph);
  const pairs = nearbyNonAdjacentPairs(graph, hops, adjacency);
  const suggestions: LinkSuggestion[] = [];

  for (const [source, target] of pairs) {
    const left = neighborSet(adjacency, source);
    const right = neighborSet(adjacency, target);
    for (const method of methods) {
      const score = scoreLinkPair(method, left, right, adjacency);
      if (score <= 0 || !Number.isFinite(score)) {
        continue;
      }
      suggestions.push({ source, target, score, method });
    }
  }

  suggestions.sort((left, right) => {
    if (left.score !== right.score) {
      return right.score - left.score;
    }
    const sourceOrder = left.source.localeCompare(right.source);
    if (sourceOrder !== 0) {
      return sourceOrder;
    }
    const targetOrder = left.target.localeCompare(right.target);
    if (targetOrder !== 0) {
      return targetOrder;
    }
    return left.method.localeCompare(right.method);
  });

  if (limit === undefined || limit >= suggestions.length) {
    return suggestions;
  }
  return suggestions.slice(0, Math.max(0, limit));
}
