import type { CommunityQualityFunction } from '@caeher/knowledge-graph-contracts';

import type { WeightedCommunityGraph } from '../community-graph.js';
import { shuffledCopy } from '../seeded-rng.js';

/** Grafo de un nivel: cada índice es un nodo original o un grupo ya agregado. */
export interface LevelGraph {
  readonly neighbors: readonly ReadonlyMap<number, number>[];
  /** Suma de pesos incidentes. */
  readonly degree: readonly number[];
  /** Nodos originales que contiene; CPM penaliza este tamaño. */
  readonly size: readonly number[];
  readonly totalWeight: number;
}

export interface QualityOptions {
  readonly quality: CommunityQualityFunction;
  readonly resolution: number;
}

/** Comunidad de cada índice del nivel. */
export type Membership = number[];

export function toLevelGraph(graph: WeightedCommunityGraph): LevelGraph {
  const indexOf = new Map(graph.nodeIds.map((id, index) => [id, index]));
  return {
    neighbors: graph.nodeIds.map(
      (id) =>
        new Map(
          [...(graph.neighbors.get(id) ?? [])].map(([target, weight]) => [
            indexOf.get(target)!,
            weight,
          ]),
        ),
    ),
    degree: graph.nodeIds.map((id) => graph.degree.get(id) ?? 0),
    size: graph.nodeIds.map(() => 1),
    totalWeight: graph.totalWeight,
  };
}

/** Medida que penaliza la función de calidad: grado o número de nodos. */
export function nodeMass(graph: LevelGraph, options: QualityOptions) {
  return options.quality === 'cpm' ? graph.size : graph.degree;
}

/** Factor de la penalización `γ · masa · masa`. */
export function penaltyFactor(
  graph: LevelGraph,
  options: QualityOptions,
): number {
  switch (options.quality) {
    case 'cpm':
      return options.resolution;
    case 'modularity':
      return graph.totalWeight === 0
        ? 0
        : options.resolution / graph.totalWeight;
    default: {
      const _exhaustive: never = options.quality;
      return _exhaustive;
    }
  }
}

export function singletons(graph: LevelGraph): Membership {
  return graph.size.map((_, index) => index);
}

export function communityCount(membership: Membership): number {
  return new Set(membership).size;
}

const EPSILON = 1e-12;

/** Mueve cada nodo a la comunidad vecina que más mejora, hasta estabilizarse. */
export function localMoving(
  graph: LevelGraph,
  membership: Membership,
  options: QualityOptions,
  rng: () => number,
  maxIterations: number,
): void {
  const mass = nodeMass(graph, options);
  const penalty = penaltyFactor(graph, options);
  const communityMass = new Map<number, number>();
  const occupants = new Map<number, number>();
  for (const [node, community] of membership.entries()) {
    communityMass.set(
      community,
      (communityMass.get(community) ?? 0) + mass[node]!,
    );
    occupants.set(community, (occupants.get(community) ?? 0) + 1);
  }
  let nextCommunity = Math.max(-1, ...occupants.keys()) + 1;
  const nodes = singletons(graph);

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    let improved = false;
    for (const node of shuffledCopy(nodes, rng)) {
      const origin = membership[node]!;
      const weights = new Map<number, number>([[origin, 0]]);
      for (const [neighbor, weight] of graph.neighbors[node]!) {
        if (neighbor !== node) {
          const community = membership[neighbor]!;
          weights.set(community, (weights.get(community) ?? 0) + weight);
        }
      }
      communityMass.set(origin, communityMass.get(origin)! - mass[node]!);
      occupants.set(origin, occupants.get(origin)! - 1);

      // Solo se abandona la comunidad actual por una mejora estricta.
      const gainOf = (community: number) =>
        weights.get(community)! -
        penalty * mass[node]! * (communityMass.get(community) ?? 0);
      let best = origin;
      let bestGain = occupants.get(origin) === 0 ? 0 : gainOf(origin);
      for (const community of weights.keys()) {
        const gain = gainOf(community);
        if (community !== origin && gain > bestGain + EPSILON) {
          best = community;
          bestGain = gain;
        }
      }
      if (bestGain < -EPSILON) {
        best = nextCommunity;
        nextCommunity += 1;
      }
      membership[node] = best;
      communityMass.set(best, (communityMass.get(best) ?? 0) + mass[node]!);
      occupants.set(best, (occupants.get(best) ?? 0) + 1);
      improved ||= best !== origin;
    }
    if (!improved) {
      return;
    }
  }
}

/** Colapsa cada comunidad en un nodo. `superOf` indica el destino de cada índice. */
export function aggregate(
  graph: LevelGraph,
  membership: Membership,
): { readonly graph: LevelGraph; readonly superOf: readonly number[] } {
  const dense = new Map<number, number>();
  const superOf = membership.map((community) => {
    const known = dense.get(community) ?? dense.size;
    dense.set(community, known);
    return known;
  });
  const neighbors = Array.from(
    { length: dense.size },
    () => new Map<number, number>(),
  );
  const degree = neighbors.map(() => 0);
  const size = neighbors.map(() => 0);
  for (const [node, from] of superOf.entries()) {
    degree[from] = degree[from]! + graph.degree[node]!;
    size[from] = size[from]! + graph.size[node]!;
    for (const [target, weight] of graph.neighbors[node]!) {
      const to = superOf[target]!;
      neighbors[from]!.set(to, (neighbors[from]!.get(to) ?? 0) + weight);
    }
  }
  return {
    graph: { neighbors, degree, size, totalWeight: graph.totalWeight },
    superOf,
  };
}

/** Etiquetas consecutivas en el orden de los nodos. */
export function denseLabels(
  nodeIds: readonly string[],
  communities: readonly number[],
): Map<string, number> {
  const dense = new Map<number, number>();
  return new Map(
    nodeIds.map((id, index) => {
      const community = communities[index]!;
      const label = dense.get(community) ?? dense.size;
      dense.set(community, label);
      return [id, label];
    }),
  );
}
