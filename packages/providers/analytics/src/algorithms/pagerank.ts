import type { AnalyticsAlgorithmOptions } from '@caeher/knowledge-graph-contracts';

import type { BuiltAnalyticsGraph } from '../analytics-graph.js';
import {
  resolveIterativeOptions,
  type IterativeResult,
} from './iterative-options.js';

function outStrength(graph: BuiltAnalyticsGraph, nodeId: string): number {
  const neighbors = graph.outNeighbors.get(nodeId) ?? [];
  if (neighbors.length === 0) {
    return 0;
  }
  return neighbors.reduce((sum, edge) => sum + edge.weight, 0);
}

export function pageRankCentrality(
  graph: BuiltAnalyticsGraph,
  options: AnalyticsAlgorithmOptions = {},
): IterativeResult {
  const { nodeIds } = graph;
  const n = nodeIds.length;
  if (n === 0) {
    return { values: new Map(), converged: true };
  }
  if (n === 1) {
    return { values: new Map([[nodeIds[0]!, 1]]), converged: true };
  }

  const damping = options.damping ?? 0.85;
  const { maxIterations, tolerance } = resolveIterativeOptions(options);
  const strengths = new Map(nodeIds.map((id) => [id, outStrength(graph, id)]));
  const ranks = new Map(nodeIds.map((id) => [id, 1 / n]));
  let converged = false;

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const danglingSum = nodeIds.reduce((sum, id) => {
      return strengths.get(id) === 0 ? sum + (ranks.get(id) ?? 0) : sum;
    }, 0);
    const base = (1 - damping) / n + (damping * danglingSum) / n;
    const next = new Map<string, number>();
    let delta = 0;

    for (const id of nodeIds) {
      let incoming = 0;
      for (const edge of graph.inNeighbors.get(id) ?? []) {
        const strength = strengths.get(edge.target) ?? 0;
        if (strength === 0) {
          continue;
        }
        incoming += (ranks.get(edge.target) ?? 0) * (edge.weight / strength);
      }
      const value = base + damping * incoming;
      delta += Math.abs(value - (ranks.get(id) ?? 0));
      next.set(id, value);
    }

    ranks.clear();
    for (const [id, value] of next) {
      ranks.set(id, value);
    }
    if (delta < tolerance) {
      converged = true;
      break;
    }
  }

  return { values: ranks, converged };
}
