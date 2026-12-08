import type { CommunityDetectionOptions } from '@caeher/knowledge-graph-contracts';

import type { WeightedCommunityGraph } from '../community-graph.js';
import { createSeededRng } from '../seeded-rng.js';
import {
  aggregate,
  denseLabels,
  localMoving,
  singletons,
  toLevelGraph,
} from './multilevel.js';

export function computeModularity(
  graph: WeightedCommunityGraph,
  partition: Map<string, number>,
  resolution: number,
): number {
  const twoM = graph.totalWeight;
  if (twoM === 0) {
    return 0;
  }
  const communities = new Map<number, string[]>();
  for (const nodeId of graph.nodeIds) {
    const label = partition.get(nodeId);
    if (label === undefined) {
      continue;
    }
    const members = communities.get(label);
    if (members === undefined) {
      communities.set(label, [nodeId]);
    } else {
      members.push(nodeId);
    }
  }

  let quality = 0;
  for (const members of communities.values()) {
    const memberSet = new Set(members);
    let internal = 0;
    let degreeSum = 0;
    for (const nodeId of members) {
      degreeSum += graph.degree.get(nodeId) ?? 0;
      for (const [neighbor, weight] of graph.neighbors.get(nodeId) ?? []) {
        if (memberSet.has(neighbor)) {
          internal += weight;
        }
      }
    }
    const density = degreeSum / twoM;
    quality += internal / twoM - resolution * density * density;
  }
  return quality;
}

export function louvain(
  graph: WeightedCommunityGraph,
  options: CommunityDetectionOptions = {},
): { readonly labels: Map<string, number>; readonly modularity: number } {
  const resolution = options.resolution ?? 1;
  const maxIterations = options.maxIterations ?? 100;
  const rng = createSeededRng(options.seed ?? 1);
  if (graph.nodeIds.length === 0) {
    return { labels: new Map(), modularity: 0 };
  }

  let level = toLevelGraph(graph);
  let position: readonly number[] = singletons(level);
  for (;;) {
    const membership = singletons(level);
    localMoving(
      level,
      membership,
      { quality: 'modularity', resolution },
      rng,
      maxIterations,
    );
    const next = aggregate(level, membership);
    position = position.map((index) => next.superOf[index]!);
    if (next.graph.size.length === level.size.length) {
      break;
    }
    level = next.graph;
  }

  const labels = denseLabels(graph.nodeIds, position);
  return { labels, modularity: computeModularity(graph, labels, resolution) };
}
