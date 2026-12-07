import type { CommunityDetectionOptions } from '@knowledge-graph/contracts';

import type { WeightedCommunityGraph } from '../community-graph.js';
import { createSeededRng, shuffledCopy } from '../seeded-rng.js';

interface MutableGraph {
  readonly nodeIds: readonly string[];
  readonly neighbors: Map<string, Map<string, number>>;
  readonly degree: Map<string, number>;
  totalWeight: number;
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

function modularityGain(
  twoM: number,
  nodeDegree: number,
  communityWeight: number,
  communityTotal: number,
  resolution: number,
): number {
  if (twoM === 0) {
    return 0;
  }
  return communityWeight - (resolution * nodeDegree * communityTotal) / twoM;
}

function localMoving(
  graph: MutableGraph,
  communities: Map<string, number>,
  resolution: number,
  rng: () => number,
  maxIterations: number,
): boolean {
  const communityTotal = new Map<number, number>();
  for (const nodeId of graph.nodeIds) {
    const community = communities.get(nodeId)!;
    communityTotal.set(
      community,
      (communityTotal.get(community) ?? 0) + (graph.degree.get(nodeId) ?? 0),
    );
  }
  let nextCommunity = 0;
  for (const community of communityTotal.keys()) {
    if (community >= nextCommunity) {
      nextCommunity = community + 1;
    }
  }

  let anyMove = false;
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
        const gain = modularityGain(
          graph.totalWeight,
          nodeDegree,
          communityWeight,
          communityTotal.get(community) ?? 0,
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
          (communityTotal.get(origin) ?? 0) === 0 ? origin : nextCommunity;
        if (assigned === nextCommunity) {
          nextCommunity += 1;
          communityTotal.set(assigned, 0);
        }
      }

      communities.set(nodeId, assigned);
      communityTotal.set(
        assigned,
        (communityTotal.get(assigned) ?? 0) + nodeDegree,
      );
      if (assigned !== origin) {
        improved = true;
        anyMove = true;
      }
    }
    if (!improved) {
      break;
    }
  }
  return anyMove;
}

function aggregateGraph(
  graph: MutableGraph,
  communities: Map<string, number>,
): {
  readonly graph: MutableGraph;
  readonly superIds: readonly string[];
} {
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
    graph: {
      nodeIds: superIds,
      neighbors: superNeighbors,
      degree: superDegree,
      totalWeight,
    },
    superIds,
  };
}

function unfoldAssignments(
  levels: readonly ReadonlyMap<string, string>[],
): Map<string, string> {
  if (levels.length === 0) {
    return new Map();
  }
  let current = new Map(levels[0]);
  for (let index = 1; index < levels.length; index += 1) {
    const nextLevel = levels[index]!;
    const unfolded = new Map<string, string>();
    for (const [nodeId, community] of current) {
      unfolded.set(nodeId, nextLevel.get(community) ?? community);
    }
    current = unfolded;
  }
  return current;
}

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

function identityNumericMembership(
  nodeIds: readonly string[],
): Map<string, number> {
  const membership = new Map<string, number>();
  for (const [index, nodeId] of nodeIds.entries()) {
    membership.set(nodeId, index);
  }
  return membership;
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

  let current = cloneMutable(graph);
  const levels: Map<string, string>[] = [];

  while (true) {
    const membership = identityNumericMembership(current.nodeIds);
    localMoving(current, membership, resolution, rng, maxIterations);
    const level = new Map<string, string>();
    for (const [nodeId, community] of membership) {
      level.set(nodeId, String(community));
    }
    levels.push(level);

    const aggregated = aggregateGraph(current, membership);
    if (aggregated.graph.nodeIds.length >= current.nodeIds.length) {
      break;
    }
    current = aggregated.graph;
  }

  const unfolded = unfoldAssignments(levels);
  const remap = new Map<string, number>();
  let next = 0;
  const labels = new Map<string, number>();
  for (const nodeId of graph.nodeIds) {
    const key = unfolded.get(nodeId) ?? nodeId;
    let label = remap.get(key);
    if (label === undefined) {
      label = next;
      next += 1;
      remap.set(key, label);
    }
    labels.set(nodeId, label);
  }

  return {
    labels,
    modularity: computeModularity(graph, labels, resolution),
  };
}
