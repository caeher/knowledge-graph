import type { AnalyticsAlgorithmOptions } from '@knowledge-graph/contracts';

import type { BuiltAnalyticsGraph } from '../analytics-graph.js';

import { createSeededRng } from './seeded-rng.js';

function accumulateBrandesFromSource(
  graph: BuiltAnalyticsGraph,
  sourceId: string,
  scores: Map<string, number>,
): void {
  const stack: string[] = [];
  const predecessors = new Map<string, string[]>();
  const sigma = new Map<string, number>();
  const distance = new Map<string, number>();
  for (const id of graph.nodeIds) {
    predecessors.set(id, []);
    sigma.set(id, 0);
    distance.set(id, -1);
  }
  sigma.set(sourceId, 1);
  distance.set(sourceId, 0);

  const queue: string[] = [sourceId];
  let queueHead = 0;
  while (queueHead < queue.length) {
    const current = queue[queueHead]!;
    queueHead += 1;
    stack.push(current);
    for (const edge of graph.outNeighbors.get(current) ?? []) {
      const found = distance.get(edge.target) ?? -1;
      if (found < 0) {
        distance.set(edge.target, (distance.get(current) ?? 0) + 1);
        queue.push(edge.target);
      }
      if ((distance.get(edge.target) ?? 0) === (distance.get(current) ?? 0) + 1) {
        sigma.set(
          edge.target,
          (sigma.get(edge.target) ?? 0) + (sigma.get(current) ?? 0),
        );
        predecessors.get(edge.target)!.push(current);
      }
    }
  }

  const delta = new Map(graph.nodeIds.map((id) => [id, 0]));
  while (stack.length > 0) {
    const node = stack.pop()!;
    for (const pred of predecessors.get(node) ?? []) {
      const contribution =
        ((sigma.get(pred) ?? 0) / (sigma.get(node) ?? 1)) *
        (1 + (delta.get(node) ?? 0));
      delta.set(pred, (delta.get(pred) ?? 0) + contribution);
    }
    if (node !== sourceId) {
      scores.set(node, (scores.get(node) ?? 0) + (delta.get(node) ?? 0));
    }
  }
}

function brandesUnweighted(
  graph: BuiltAnalyticsGraph,
): Map<string, number> {
  const scores = new Map(graph.nodeIds.map((id) => [id, 0]));
  for (const source of graph.nodeIds) {
    accumulateBrandesFromSource(graph, source, scores);
  }
  if (!graph.directed) {
    for (const [id, value] of scores) {
      scores.set(id, value / 2);
    }
  }
  const n = graph.nodeIds.length;
  if (n <= 2) {
    return scores;
  }
  const scale = graph.directed ? (n - 1) * (n - 2) : ((n - 1) * (n - 2)) / 2;
  for (const id of graph.nodeIds) {
    scores.set(id, (scores.get(id) ?? 0) / scale);
  }
  return scores;
}

export function betweennessCentrality(
  graph: BuiltAnalyticsGraph,
  options: AnalyticsAlgorithmOptions = {},
): Map<string, number> {
  void options;
  return brandesUnweighted(graph);
}

export function betweennessSamplingCentrality(
  graph: BuiltAnalyticsGraph,
  options: AnalyticsAlgorithmOptions = {},
): Map<string, number> {
  const n = graph.nodeIds.length;
  if (n === 0) {
    return new Map();
  }
  const sampleSize = Math.min(
    options.sampleSize ?? Math.max(2, Math.ceil(Math.sqrt(n))),
    n,
  );
  const rng = createSeededRng(options.seed ?? 1);
  const pool = [...graph.nodeIds];
  const sampled: string[] = [];
  while (sampled.length < sampleSize && pool.length > 0) {
    const index = Math.floor(rng() * pool.length);
    sampled.push(pool.splice(index, 1)[0]!);
  }

  const scores = new Map(graph.nodeIds.map((id) => [id, 0]));
  const subs = { ...graph, nodeIds: graph.nodeIds };
  for (const source of sampled) {
    accumulateBrandesFromSource(subs, source, scores);
  }

  const scale = sampleSize === 0 ? 1 : (n / sampleSize) * Math.max(n - 1, 1);
  for (const id of graph.nodeIds) {
    scores.set(id, (scores.get(id) ?? 0) / scale);
  }
  return scores;
}