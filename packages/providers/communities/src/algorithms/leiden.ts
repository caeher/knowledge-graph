import type {
  CommunityDetectionOptions,
  CommunityQualityFunction,
} from '@knowledge-graph/contracts';

import type { WeightedCommunityGraph } from '../community-graph.js';
import { createSeededRng, shuffledCopy } from '../seeded-rng.js';
import { computeModularity } from './louvain.js';

interface MutableGraph {
  readonly nodeIds: readonly string[];
  readonly neighbors: Map<string, Map<string, number>>;
  readonly degree: Map<string, number>;
  totalWeight: number;
}

export interface LeidenResult {
  readonly labels: Map<string, number>;
  readonly modularity: number;
  readonly hierarchy: readonly Map<string, number>[];
}

function cloneMutable(graph: WeightedCommunityGraph): MutableGraph {
  const neighbors = new Map<string, Map<string, number>>();
  const degree = new Map<string, number>();
  for (const nodeId of graph.nodeIds) {
    neighbors.set(nodeId, new Map(graph.neighbors.get(nodeId)));
    degree.set(nodeId, graph.degree.get(nodeId) ?? 0);
  }
  return {
    nodeIds: graph.nodeIds,
    neighbors,
    degree,
    totalWeight: graph.totalWeight,
  };
}

function qualityGain(
  qualityFunction: CommunityQualityFunction,
  twoM: number,
  nodeDegree: number,
  communityWeight: number,
  communityTotal: number,
  communitySize: number,
  resolution: number,
): number {
  switch (qualityFunction) {
    case 'modularity':
      if (twoM === 0) {
        return 0;
      }
      return (
        communityWeight - (resolution * nodeDegree * communityTotal) / twoM
      );
    case 'cpm':
      return communityWeight - resolution * communitySize;
    default: {
      const _exhaustive: never = qualityFunction;
      return _exhaustive;
    }
  }
}

function identityNumericMembership(
  nodeIds: readonly string[],
): Map<string, number> {
  const membership = new Map<string, number>();
  for (const [index, nodeId] of nodeIds.entries()) {
    membership.set(nodeId, index);
  }
  return membership;
}

function localMoving(
  graph: MutableGraph,
  communities: Map<string, number>,
  qualityFunction: CommunityQualityFunction,
  resolution: number,
  rng: () => number,
  maxIterations: number,
): void {
  const communityTotal = new Map<number, number>();
  const communitySize = new Map<number, number>();
  for (const nodeId of graph.nodeIds) {
    const community = communities.get(nodeId)!;
    communityTotal.set(
      community,
      (communityTotal.get(community) ?? 0) + (graph.degree.get(nodeId) ?? 0),
    );
    communitySize.set(community, (communitySize.get(community) ?? 0) + 1);
  }
  let nextCommunity = 0;
  for (const community of communityTotal.keys()) {
    if (community >= nextCommunity) {
      nextCommunity = community + 1;
    }
  }

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    let improved = false;
    const order = shuffledCopy(graph.nodeIds, rng);
    for (const nodeId of order) {
      const nodeDegree = graph.degree.get(nodeId) ?? 0;
      const origin = communities.get(nodeId)!;
      communityTotal.set(
        origin,
        (communityTotal.get(origin) ?? 0) - nodeDegree,
      );
      communitySize.set(origin, (communitySize.get(origin) ?? 0) - 1);

      const neighborCommunities = new Map<number, number>();
      const incident = graph.neighbors.get(nodeId) ?? new Map();
      for (const [neighbor, weight] of incident) {
        if (neighbor === nodeId) {
          continue;
        }
        const community = communities.get(neighbor);
        if (community === undefined) {
          continue;
        }
        neighborCommunities.set(
          community,
          (neighborCommunities.get(community) ?? 0) + weight,
        );
      }

      let bestCommunity = -1;
      let bestGain = 0;
      for (const [community, communityWeight] of neighborCommunities) {
        const gain = qualityGain(
          qualityFunction,
          graph.totalWeight,
          nodeDegree,
          communityWeight,
          communityTotal.get(community) ?? 0,
          communitySize.get(community) ?? 0,
          resolution,
        );
        if (
          gain > bestGain ||
          (gain === bestGain &&
            gain > 0 &&
            (bestCommunity < 0 || community < bestCommunity))
        ) {
          bestGain = gain;
          bestCommunity = community;
        }
      }

      let assigned = bestCommunity;
      if (assigned < 0) {
        assigned =
          (communitySize.get(origin) ?? 0) === 0 ? origin : nextCommunity;
        if (assigned === nextCommunity) {
          nextCommunity += 1;
          communityTotal.set(assigned, 0);
          communitySize.set(assigned, 0);
        }
      }

      communities.set(nodeId, assigned);
      communityTotal.set(
        assigned,
        (communityTotal.get(assigned) ?? 0) + nodeDegree,
      );
      communitySize.set(assigned, (communitySize.get(assigned) ?? 0) + 1);
      if (assigned !== origin) {
        improved = true;
      }
    }
    if (!improved) {
      break;
    }
  }
}

function inducedComponents(
  graph: MutableGraph,
  members: readonly string[],
): string[][] {
  const allowed = new Set(members);
  const remaining = [...members].sort((a, b) => a.localeCompare(b));
  const visited = new Set<string>();
  const components: string[][] = [];

  for (const start of remaining) {
    if (visited.has(start)) {
      continue;
    }
    const queue = [start];
    visited.add(start);
    const component: string[] = [];
    let head = 0;
    while (head < queue.length) {
      const current = queue[head]!;
      head += 1;
      component.push(current);
      for (const neighbor of graph.neighbors.get(current)?.keys() ?? []) {
        if (!allowed.has(neighbor) || visited.has(neighbor)) {
          continue;
        }
        visited.add(neighbor);
        queue.push(neighbor);
      }
    }
    component.sort((a, b) => a.localeCompare(b));
    components.push(component);
  }
  return components;
}

function refine(graph: MutableGraph, membership: Map<string, number>): void {
  const grouped = new Map<number, string[]>();
  for (const nodeId of graph.nodeIds) {
    const community = membership.get(nodeId)!;
    const members = grouped.get(community);
    if (members === undefined) {
      grouped.set(community, [nodeId]);
    } else {
      members.push(nodeId);
    }
  }

  let nextId = 0;
  for (const community of grouped.keys()) {
    if (community >= nextId) {
      nextId = community + 1;
    }
  }

  const communityIds = [...grouped.keys()].sort((a, b) => a - b);
  for (const community of communityIds) {
    const members = grouped.get(community) ?? [];
    const components = inducedComponents(graph, members);
    if (components.length <= 1) {
      continue;
    }
    for (const [index, component] of components.entries()) {
      const assigned = index === 0 ? community : nextId;
      if (index > 0) {
        nextId += 1;
      }
      for (const nodeId of component) {
        membership.set(nodeId, assigned);
      }
    }
  }
}

function aggregateGraph(
  graph: MutableGraph,
  communities: Map<string, number>,
): MutableGraph {
  const used = [...new Set(communities.values())].sort((a, b) => a - b);
  const superIds = used.map((id) => String(id));
  const superOf = new Map<number, string>();
  for (const [index, id] of used.entries()) {
    superOf.set(id, superIds[index]!);
  }

  const superNeighbors = new Map<string, Map<string, number>>();
  const superDegree = new Map<string, number>();
  for (const superId of superIds) {
    superNeighbors.set(superId, new Map());
    superDegree.set(superId, 0);
  }

  let totalWeight = 0;
  for (const nodeId of graph.nodeIds) {
    const fromSuper = superOf.get(communities.get(nodeId)!)!;
    for (const [target, weight] of graph.neighbors.get(nodeId) ?? []) {
      const toSuper = superOf.get(communities.get(target)!)!;
      const bucket = superNeighbors.get(fromSuper)!;
      bucket.set(toSuper, (bucket.get(toSuper) ?? 0) + weight);
      totalWeight += weight;
    }
  }

  for (const [superId, neighbors] of superNeighbors) {
    let degree = 0;
    for (const weight of neighbors.values()) {
      degree += weight;
    }
    superDegree.set(superId, degree);
  }

  return {
    nodeIds: superIds,
    neighbors: superNeighbors,
    degree: superDegree,
    totalWeight,
  };
}

function denseLabels(
  nodeIds: readonly string[],
  keys: Map<string, string>,
): Map<string, number> {
  const remap = new Map<string, number>();
  let next = 0;
  const labels = new Map<string, number>();
  for (const nodeId of nodeIds) {
    const key = keys.get(nodeId) ?? nodeId;
    let label = remap.get(key);
    if (label === undefined) {
      label = next;
      next += 1;
      remap.set(key, label);
    }
    labels.set(nodeId, label);
  }
  return labels;
}

export function leiden(
  graph: WeightedCommunityGraph,
  options: CommunityDetectionOptions = {},
): LeidenResult {
  const resolution = options.resolution ?? 1;
  const maxIterations = options.maxIterations ?? 100;
  const qualityFunction: CommunityQualityFunction =
    options.qualityFunction ?? 'modularity';
  const rng = createSeededRng(options.seed ?? 1);
  if (graph.nodeIds.length === 0) {
    return { labels: new Map(), modularity: 0, hierarchy: [] };
  }

  let current = cloneMutable(graph);
  const originalToCurrent = new Map<string, string>();
  for (const nodeId of graph.nodeIds) {
    originalToCurrent.set(nodeId, nodeId);
  }
  const hierarchy: Map<string, number>[] = [];

  while (true) {
    const membership = identityNumericMembership(current.nodeIds);
    localMoving(
      current,
      membership,
      qualityFunction,
      resolution,
      rng,
      maxIterations,
    );
    refine(current, membership);

    for (const nodeId of graph.nodeIds) {
      const currentId = originalToCurrent.get(nodeId)!;
      originalToCurrent.set(
        nodeId,
        String(membership.get(currentId) ?? currentId),
      );
    }
    hierarchy.push(denseLabels(graph.nodeIds, originalToCurrent));

    const aggregated = aggregateGraph(current, membership);
    if (aggregated.nodeIds.length >= current.nodeIds.length) {
      break;
    }
    current = aggregated;
  }

  const labels = hierarchy[hierarchy.length - 1] ?? new Map();
  return {
    labels,
    modularity: computeModularity(graph, labels, resolution),
    hierarchy,
  };
}
