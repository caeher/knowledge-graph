import { compareIds } from '@caeher/knowledge-graph-contracts';
import type {
  CommunityDetectionOptions,
  CommunityGraphEdge,
  CommunityGraphNode,
} from '@caeher/knowledge-graph-contracts';

export interface WeightedCommunityGraph {
  readonly directed: boolean;
  readonly nodeIds: readonly string[];
  readonly neighbors: ReadonlyMap<string, ReadonlyMap<string, number>>;
  readonly degree: ReadonlyMap<string, number>;
  readonly totalWeight: number;
}

function filterEdges(
  edges: readonly CommunityGraphEdge[],
  options: CommunityDetectionOptions,
): CommunityGraphEdge[] {
  const types = options.relationshipTypes;
  if (types === undefined || types.length === 0) {
    return [...edges];
  }
  const allowed = new Set(types);
  return edges.filter(
    (edge) => edge.type !== undefined && allowed.has(edge.type),
  );
}

function edgeIsDirected(
  edge: CommunityGraphEdge,
  graphDirected: boolean,
): boolean {
  if (!graphDirected) {
    return false;
  }
  return edge.directed ?? true;
}

export function freezeNodeSnapshot(
  nodes: readonly CommunityGraphNode[],
): CommunityGraphNode[] {
  return nodes.map((node) => ({ id: node.id }));
}

export function freezeEdgeSnapshot(
  edges: readonly CommunityGraphEdge[],
): CommunityGraphEdge[] {
  return edges.map((edge) => ({
    ...(edge.id === undefined ? {} : { id: edge.id }),
    source: edge.source,
    target: edge.target,
    ...(edge.type === undefined ? {} : { type: edge.type }),
    ...(edge.directed === undefined ? {} : { directed: edge.directed }),
    ...(edge.weight === undefined ? {} : { weight: edge.weight }),
  }));
}

export function buildWeightedCommunityGraph(
  nodes: readonly CommunityGraphNode[],
  edges: readonly CommunityGraphEdge[],
  options: CommunityDetectionOptions = {},
): WeightedCommunityGraph {
  const directed = options.directed ?? false;
  const useWeight = options.useWeight ?? true;
  const nodeIds = nodes.map((node) => node.id).sort((a, b) => compareIds(a, b));
  const nodeSet = new Set(nodeIds);
  const filtered = filterEdges(edges, options).sort((a, b) => {
    const keyA = `${a.source}\0${a.target}\0${a.type ?? ''}\0${a.id ?? ''}`;
    const keyB = `${b.source}\0${b.target}\0${b.type ?? ''}\0${b.id ?? ''}`;
    return compareIds(keyA, keyB);
  });

  const neighborBuckets = new Map<string, Map<string, number>>();
  for (const id of nodeIds) {
    neighborBuckets.set(id, new Map());
  }

  const addEdge = (from: string, to: string, weight: number) => {
    if (!nodeSet.has(from) || !nodeSet.has(to)) {
      return;
    }
    const bucket = neighborBuckets.get(from)!;
    bucket.set(to, (bucket.get(to) ?? 0) + weight);
  };

  for (const edge of filtered) {
    const weight =
      useWeight && edge.weight !== undefined && Number.isFinite(edge.weight)
        ? edge.weight
        : 1;
    const isDirected = edgeIsDirected(edge, directed);
    addEdge(edge.source, edge.target, weight);
    if (!isDirected && edge.source !== edge.target) {
      addEdge(edge.target, edge.source, weight);
    }
  }

  const neighbors = new Map<string, ReadonlyMap<string, number>>();
  const degree = new Map<string, number>();
  let totalWeight = 0;
  for (const id of nodeIds) {
    const bucket = neighborBuckets.get(id)!;
    neighbors.set(id, bucket);
    let nodeDegree = 0;
    for (const weight of bucket.values()) {
      nodeDegree += weight;
      totalWeight += weight;
    }
    degree.set(id, nodeDegree);
  }

  return {
    directed,
    nodeIds,
    neighbors,
    degree,
    totalWeight,
  };
}
