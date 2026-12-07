import type { BuiltAnalyticsGraph } from '../analytics-graph.js';
import { isUsablePathCost, type PathCostFn } from '../path-cost.js';
import type { WeightedPath } from '../structural-types.js';

import { edgePairKey } from './adjacency.js';

interface PathSearchLimits {
  readonly forbiddenNodes: ReadonlySet<string>;
  readonly forbiddenEdges: ReadonlySet<string>;
}

function emptyLimits(): PathSearchLimits {
  return { forbiddenNodes: new Set(), forbiddenEdges: new Set() };
}

function samePath(left: WeightedPath, right: WeightedPath): boolean {
  if (left.nodeIds.length !== right.nodeIds.length) {
    return false;
  }
  return left.nodeIds.every((nodeId, index) => nodeId === right.nodeIds[index]);
}

function comparePaths(left: WeightedPath, right: WeightedPath): number {
  if (left.cost !== right.cost) {
    return left.cost - right.cost;
  }
  const leftKey = left.nodeIds.join('\0');
  const rightKey = right.nodeIds.join('\0');
  return leftKey.localeCompare(rightKey);
}

function reconstructPath(
  previous: ReadonlyMap<string, string>,
  source: string,
  target: string,
  distances: ReadonlyMap<string, number>,
): WeightedPath | undefined {
  const cost = distances.get(target);
  if (cost === undefined || !Number.isFinite(cost)) {
    return undefined;
  }
  const nodeIds = [target];
  let current = target;
  while (current !== source) {
    const pred = previous.get(current);
    if (pred === undefined) {
      return undefined;
    }
    nodeIds.push(pred);
    current = pred;
  }
  nodeIds.reverse();
  return { nodeIds, cost };
}

export function dijkstraPath(
  graph: BuiltAnalyticsGraph,
  source: string,
  target: string,
  costOf: PathCostFn,
  limits: PathSearchLimits = emptyLimits(),
): WeightedPath | undefined {
  if (!graph.nodeIds.includes(source) || !graph.nodeIds.includes(target)) {
    return undefined;
  }
  if (limits.forbiddenNodes.has(source)) {
    return undefined;
  }
  if (source === target) {
    return { nodeIds: [source], cost: 0 };
  }

  const distances = new Map<string, number>();
  const previous = new Map<string, string>();
  for (const id of graph.nodeIds) {
    distances.set(id, Number.POSITIVE_INFINITY);
  }
  distances.set(source, 0);

  const visited = new Set<string>();
  while (visited.size < graph.nodeIds.length) {
    let current: string | undefined;
    let best = Number.POSITIVE_INFINITY;
    for (const id of graph.nodeIds) {
      if (visited.has(id) || limits.forbiddenNodes.has(id)) {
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
    if (current === target) {
      break;
    }
    visited.add(current);

    for (const edge of graph.outNeighbors.get(current) ?? []) {
      if (limits.forbiddenNodes.has(edge.target)) {
        continue;
      }
      const key = edgePairKey(current, edge.target, graph.directed);
      if (limits.forbiddenEdges.has(key)) {
        continue;
      }
      const step = costOf(edge.weight);
      if (!isUsablePathCost(step)) {
        continue;
      }
      const next = best + step;
      const existing = distances.get(edge.target) ?? Number.POSITIVE_INFINITY;
      if (next < existing) {
        distances.set(edge.target, next);
        previous.set(edge.target, current);
      }
    }
  }

  return reconstructPath(previous, source, target, distances);
}

function pathCost(
  graph: BuiltAnalyticsGraph,
  nodeIds: readonly string[],
  costOf: PathCostFn,
): number | undefined {
  if (nodeIds.length === 0) {
    return undefined;
  }
  if (nodeIds.length === 1) {
    return 0;
  }
  let total = 0;
  for (let index = 0; index < nodeIds.length - 1; index += 1) {
    const from = nodeIds[index]!;
    const to = nodeIds[index + 1]!;
    const edge = (graph.outNeighbors.get(from) ?? []).find(
      (candidate) => candidate.target === to,
    );
    if (edge === undefined) {
      return undefined;
    }
    const step = costOf(edge.weight);
    if (!isUsablePathCost(step)) {
      return undefined;
    }
    total += step;
  }
  return total;
}

export function yenKShortestPaths(
  graph: BuiltAnalyticsGraph,
  source: string,
  target: string,
  k: number,
  costOf: PathCostFn,
): WeightedPath[] {
  if (k < 1) {
    return [];
  }
  const first = dijkstraPath(graph, source, target, costOf);
  if (first === undefined) {
    return [];
  }
  const accepted: WeightedPath[] = [first];
  const candidates: WeightedPath[] = [];

  const consider = (path: WeightedPath): void => {
    const already =
      accepted.some((item) => samePath(item, path)) ||
      candidates.some((item) => samePath(item, path));
    if (!already) {
      candidates.push(path);
    }
  };

  for (let pathIndex = 1; pathIndex < k; pathIndex += 1) {
    const previous = accepted[pathIndex - 1]!;
    for (let spurIndex = 0; spurIndex < previous.nodeIds.length - 1; spurIndex += 1) {
      const spurNode = previous.nodeIds[spurIndex]!;
      const root = previous.nodeIds.slice(0, spurIndex + 1);
      const forbiddenEdges = new Set<string>();
      const forbiddenNodes = new Set<string>();

      for (const path of accepted) {
        if (
          path.nodeIds.length > spurIndex &&
          root.every((nodeId, index) => path.nodeIds[index] === nodeId)
        ) {
          const from = path.nodeIds[spurIndex]!;
          const to = path.nodeIds[spurIndex + 1];
          if (to !== undefined) {
            forbiddenEdges.add(edgePairKey(from, to, graph.directed));
          }
        }
      }
      for (const nodeId of root) {
        if (nodeId !== spurNode) {
          forbiddenNodes.add(nodeId);
        }
      }

      const spurPath = dijkstraPath(graph, spurNode, target, costOf, {
        forbiddenNodes,
        forbiddenEdges,
      });
      if (spurPath === undefined) {
        continue;
      }
      const nodeIds = [...root.slice(0, -1), ...spurPath.nodeIds];
      const cost = pathCost(graph, nodeIds, costOf);
      if (cost === undefined) {
        continue;
      }
      consider({ nodeIds, cost });
    }

    if (candidates.length === 0) {
      break;
    }
    candidates.sort(comparePaths);
    const next = candidates.shift();
    if (next === undefined) {
      break;
    }
    accepted.push(next);
  }

  return accepted;
}
