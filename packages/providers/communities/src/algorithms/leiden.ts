import type { CommunityDetectionOptions } from '@caeher/knowledge-graph-contracts';

import type { WeightedCommunityGraph } from '../community-graph.js';
import { createSeededRng, shuffledCopy } from '../seeded-rng.js';
import { computeModularity } from './louvain.js';
import {
  aggregate,
  communityCount,
  denseLabels,
  localMoving,
  nodeMass,
  penaltyFactor,
  singletons,
  toLevelGraph,
  type LevelGraph,
  type Membership,
  type QualityOptions,
} from './multilevel.js';

export interface LeidenResult {
  readonly labels: Map<string, number>;
  readonly modularity: number;
  /** Particiones anidadas, de la más fina a la definitiva. */
  readonly hierarchy: readonly Map<string, number>[];
}

/** Separa las comunidades que quedaron partidas al marcharse un nodo puente. */
function splitDisconnected(
  graph: LevelGraph,
  membership: Membership,
): Membership {
  const result: Membership = membership.map(() => -1);
  let next = 0;
  for (const start of singletons(graph)) {
    if (result[start] !== -1) {
      continue;
    }
    result[start] = next;
    const queue = [start];
    for (const current of queue) {
      for (const neighbor of graph.neighbors[current]!.keys()) {
        if (
          result[neighbor] === -1 &&
          membership[neighbor] === membership[start]
        ) {
          result[neighbor] = next;
          queue.push(neighbor);
        }
      }
    }
    next += 1;
  }
  return result;
}

/**
 * Refinamiento: dentro de cada comunidad parte de nodos sueltos y solo une los que
 * están bien conectados con el resto. Los grupos resultantes son conexos.
 */
function refine(
  graph: LevelGraph,
  membership: Membership,
  options: QualityOptions,
  rng: () => number,
): Membership {
  const mass = nodeMass(graph, options);
  const penalty = penaltyFactor(graph, options);
  const communityMass = new Map<number, number>();
  for (const [node, community] of membership.entries()) {
    communityMass.set(
      community,
      (communityMass.get(community) ?? 0) + mass[node]!,
    );
  }
  const refined = singletons(graph);
  const groupMass = [...mass];
  const occupants = refined.map(() => 1);
  // Peso entre cada grupo refinado y el resto de su comunidad.
  const external = refined.map((node) => {
    let weight = 0;
    for (const [neighbor, value] of graph.neighbors[node]!) {
      if (neighbor !== node && membership[neighbor] === membership[node]) {
        weight += value;
      }
    }
    return weight;
  });
  const wellConnected = (group: number, community: number) =>
    external[group]! >=
    penalty *
      groupMass[group]! *
      (communityMass.get(community)! - groupMass[group]!) -
      1e-12;

  for (const node of shuffledCopy(singletons(graph), rng)) {
    const community = membership[node]!;
    if (occupants[refined[node]!] !== 1 || !wellConnected(node, community)) {
      continue;
    }
    const weights = new Map<number, number>();
    for (const [neighbor, weight] of graph.neighbors[node]!) {
      if (neighbor !== node && membership[neighbor] === community) {
        const group = refined[neighbor]!;
        weights.set(group, (weights.get(group) ?? 0) + weight);
      }
    }
    let best = node;
    let bestGain = 0;
    for (const [group, weight] of weights) {
      const gain = weight - penalty * mass[node]! * groupMass[group]!;
      if (gain > bestGain + 1e-12 && wellConnected(group, community)) {
        best = group;
        bestGain = gain;
      }
    }
    if (best === node) {
      continue;
    }
    refined[node] = best;
    occupants[node] = 0;
    occupants[best] = occupants[best]! + 1;
    external[best] = external[best]! + external[node]! - 2 * weights.get(best)!;
    groupMass[best] = groupMass[best]! + mass[node]!;
  }
  return refined;
}

export function leiden(
  graph: WeightedCommunityGraph,
  options: CommunityDetectionOptions = {},
): LeidenResult {
  const resolution = options.resolution ?? 1;
  const quality: QualityOptions = {
    quality: options.qualityFunction ?? 'modularity',
    resolution,
  };
  const maxIterations = options.maxIterations ?? 100;
  const rng = createSeededRng(options.seed ?? 1);
  if (graph.nodeIds.length === 0) {
    return { labels: new Map(), modularity: 0, hierarchy: [] };
  }

  let level = toLevelGraph(graph);
  let membership = singletons(level);
  let position: readonly number[] = membership;
  const hierarchy: Map<string, number>[] = [];
  const record = (communities: Membership) => {
    const labels = denseLabels(
      graph.nodeIds,
      position.map((index) => communities[index]!),
    );
    const previous = hierarchy.at(-1);
    if (
      previous === undefined ||
      new Set(previous.values()).size !== new Set(labels.values()).size
    ) {
      hierarchy.push(labels);
    }
  };

  for (;;) {
    localMoving(level, membership, quality, rng, maxIterations);
    membership = splitDisconnected(level, membership);
    const refined = refine(level, membership, quality, rng);
    if (communityCount(refined) === level.size.length) {
      record(membership);
      break;
    }
    // Se agrega la partición refinada, pero el nivel siguiente arranca de la
    // obtenida al mover: así puede corregir uniones prematuras.
    record(refined);
    const next = aggregate(level, refined);
    const initial: Membership = [];
    for (const [node, target] of next.superOf.entries()) {
      initial[target] = membership[node]!;
    }
    position = position.map((index) => next.superOf[index]!);
    level = next.graph;
    membership = initial;
  }

  const labels = hierarchy.at(-1)!;
  return {
    labels,
    modularity: computeModularity(graph, labels, resolution),
    hierarchy,
  };
}
