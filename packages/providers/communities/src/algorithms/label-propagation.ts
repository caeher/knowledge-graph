import type { CommunityDetectionOptions } from '@caeher/knowledge-graph-contracts';

import type { WeightedCommunityGraph } from '../community-graph.js';
import { createSeededRng, shuffledCopy } from '../seeded-rng.js';

export function labelPropagation(
  graph: WeightedCommunityGraph,
  options: CommunityDetectionOptions = {},
): Map<string, number> {
  const labels = new Map<string, number>();
  for (const [index, nodeId] of graph.nodeIds.entries()) {
    labels.set(nodeId, index);
  }
  if (graph.nodeIds.length === 0) {
    return labels;
  }

  const rng = createSeededRng(options.seed ?? 1);
  const maxIterations = options.maxIterations ?? 100;

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    let changed = false;
    const order = shuffledCopy(graph.nodeIds, rng);

    // Cada nodo ve los cambios de esta misma pasada; si no, dos vecinos se
    // intercambiarían la etiqueta indefinidamente.
    for (const nodeId of order) {
      const neighborLabels = new Map<number, number>();
      const neighbors = graph.neighbors.get(nodeId) ?? new Map();
      for (const [neighbor, weight] of neighbors) {
        if (neighbor === nodeId) {
          continue;
        }
        const label = labels.get(neighbor);
        if (label === undefined) {
          continue;
        }
        neighborLabels.set(label, (neighborLabels.get(label) ?? 0) + weight);
      }
      if (neighborLabels.size === 0) {
        continue;
      }
      let bestScore = -1;
      const candidates: number[] = [];
      for (const [label, score] of neighborLabels) {
        if (score > bestScore) {
          bestScore = score;
          candidates.length = 0;
          candidates.push(label);
        } else if (score === bestScore) {
          candidates.push(label);
        }
      }
      if (candidates.length === 0) {
        continue;
      }
      const current = labels.get(nodeId);
      const chosen =
        current !== undefined && candidates.includes(current)
          ? current
          : pickSeeded(candidates, rng);
      if (chosen !== current) {
        labels.set(nodeId, chosen);
        changed = true;
      }
    }

    if (!changed) {
      break;
    }
  }

  return normalizeLabels(labels, graph.nodeIds);
}

function pickSeeded(candidates: readonly number[], rng: () => number): number {
  const sorted = [...candidates].sort((left, right) => left - right);
  const index = Math.floor(rng() * sorted.length);
  return sorted[Math.min(index, sorted.length - 1)]!;
}

function normalizeLabels(
  labels: Map<string, number>,
  nodeIds: readonly string[],
): Map<string, number> {
  const remap = new Map<number, number>();
  let next = 0;
  const normalized = new Map<string, number>();
  for (const nodeId of nodeIds) {
    const label = labels.get(nodeId);
    if (label === undefined) {
      continue;
    }
    let mapped = remap.get(label);
    if (mapped === undefined) {
      mapped = next;
      next += 1;
      remap.set(label, mapped);
    }
    normalized.set(nodeId, mapped);
  }
  return normalized;
}
