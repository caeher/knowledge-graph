import type { AnalyticsAlgorithmOptions } from '@caeher/knowledge-graph-contracts';

import type { BuiltAnalyticsGraph } from '../analytics-graph.js';
import {
  resolveIterativeOptions,
  type IterativeResult,
} from './iterative-options.js';

export function eigenvectorCentrality(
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

  const { maxIterations, tolerance } = resolveIterativeOptions(options);
  const vector = new Map(nodeIds.map((id) => [id, 1 / Math.sqrt(n)] as const));
  let converged = false;

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const next = new Map<string, number>();
    let normSquared = 0;
    for (const id of nodeIds) {
      // Se itera con A + I: con A sola un grafo bipartito oscila sin converger.
      let sum = vector.get(id) ?? 0;
      for (const edge of graph.inNeighbors.get(id) ?? []) {
        sum += (vector.get(edge.target) ?? 0) * edge.weight;
      }
      next.set(id, sum);
      normSquared += sum * sum;
    }
    const norm = Math.sqrt(normSquared) || 1;
    let delta = 0;
    for (const id of nodeIds) {
      const value = (next.get(id) ?? 0) / norm;
      delta += Math.abs(value - (vector.get(id) ?? 0));
      vector.set(id, value);
    }
    if (delta < tolerance) {
      converged = true;
      break;
    }
  }

  return { values: vector, converged };
}
