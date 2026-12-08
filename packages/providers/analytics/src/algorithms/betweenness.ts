import type { AnalyticsAlgorithmOptions } from '@caeher/knowledge-graph-contracts';

import type { BuiltAnalyticsGraph } from '../analytics-graph.js';

import { MinHeap } from './min-heap.js';
import { createSeededRng } from './seeded-rng.js';
import { buildCostAdjacency, type CostAdjacency } from './shortest-paths.js';

/** Dos rutas empatan aunque su suma difiera por redondeo. */
function sameDistance(left: number, right: number): boolean {
  return Math.abs(left - right) <= 1e-12 * Math.max(1, left, right);
}

function accumulateBrandesFromSource(
  adjacency: CostAdjacency,
  sourceId: string,
  scores: Map<string, number>,
): void {
  const order: string[] = [];
  const predecessors = new Map<string, string[]>([[sourceId, []]]);
  const sigma = new Map<string, number>([[sourceId, 1]]);
  const distance = new Map<string, number>([[sourceId, 0]]);
  const settled = new Set<string>();
  const heap = new MinHeap<string>();
  heap.push(0, sourceId);

  for (let entry = heap.pop(); entry !== undefined; entry = heap.pop()) {
    const current = entry.value;
    if (settled.has(current)) {
      continue;
    }
    settled.add(current);
    order.push(current);
    const base = distance.get(current)!;
    for (const [target, cost] of adjacency.get(current) ?? []) {
      if (settled.has(target)) {
        continue;
      }
      const next = base + cost;
      const known = distance.get(target);
      if (known !== undefined && sameDistance(next, known)) {
        sigma.set(target, sigma.get(target)! + sigma.get(current)!);
        predecessors.get(target)!.push(current);
      } else if (known === undefined || next < known) {
        distance.set(target, next);
        sigma.set(target, sigma.get(current)!);
        predecessors.set(target, [current]);
        heap.push(next, target);
      }
    }
  }

  const delta = new Map<string, number>();
  for (const node of order.reverse()) {
    const dependency = delta.get(node) ?? 0;
    for (const predecessor of predecessors.get(node)!) {
      delta.set(
        predecessor,
        (delta.get(predecessor) ?? 0) +
          (sigma.get(predecessor)! / sigma.get(node)!) * (1 + dependency),
      );
    }
    if (node !== sourceId) {
      scores.set(node, scores.get(node)! + dependency);
    }
  }
}

/** Suma las dependencias desde `sources` y extrapola al total de nodos. */
function betweennessFrom(
  graph: BuiltAnalyticsGraph,
  sources: readonly string[],
): Map<string, number> {
  const scores = new Map(graph.nodeIds.map((id) => [id, 0]));
  const adjacency = buildCostAdjacency(graph);
  for (const source of sources) {
    accumulateBrandesFromSource(adjacency, source, scores);
  }
  const n = graph.nodeIds.length;
  if (n <= 2) {
    return scores;
  }
  // Sin dirección cada par se cuenta dos veces, igual que en el denominador.
  const scale = n / sources.length / ((n - 1) * (n - 2));
  for (const [id, value] of scores) {
    scores.set(id, value * scale);
  }
  return scores;
}

export function betweennessCentrality(
  graph: BuiltAnalyticsGraph,
): Map<string, number> {
  return betweennessFrom(graph, graph.nodeIds);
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
    Math.max(
      1,
      Math.floor(options.sampleSize ?? Math.max(2, Math.ceil(Math.sqrt(n)))),
    ),
    n,
  );
  const rng = createSeededRng(options.seed ?? 1);
  const pool = [...graph.nodeIds];
  for (let index = 0; index < sampleSize; index += 1) {
    const other = index + Math.floor(rng() * (n - index));
    const picked = pool[other]!;
    pool[other] = pool[index]!;
    pool[index] = picked;
  }
  return betweennessFrom(graph, pool.slice(0, sampleSize));
}
