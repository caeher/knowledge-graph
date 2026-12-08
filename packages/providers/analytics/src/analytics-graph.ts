import type {
  AnalyticsAlgorithmOptions,
  AnalyticsGraphEdge,
  AnalyticsGraphNode,
} from '@caeher/knowledge-graph-contracts';

export interface AnalyticsAdjacencyEdge {
  readonly target: string;
  readonly weight: number;
}

export interface BuiltAnalyticsGraph {
  readonly directed: boolean;
  readonly useWeight: boolean;
  readonly nodeIds: readonly string[];
  readonly edges: readonly AnalyticsGraphEdge[];
  readonly outNeighbors: ReadonlyMap<string, readonly AnalyticsAdjacencyEdge[]>;
  readonly inNeighbors: ReadonlyMap<string, readonly AnalyticsAdjacencyEdge[]>;
}

function filterEdges(
  edges: readonly AnalyticsGraphEdge[],
  options: AnalyticsAlgorithmOptions,
): AnalyticsGraphEdge[] {
  const types = options.relationshipTypes;
  if (types === undefined || types.length === 0) {
    return [...edges];
  }
  const allowed = new Set(types);
  return edges.filter(
    (edge) => edge.type !== undefined && allowed.has(edge.type),
  );
}

export function buildAnalyticsGraph(
  nodes: readonly AnalyticsGraphNode[],
  edges: readonly AnalyticsGraphEdge[],
  options: AnalyticsAlgorithmOptions = {},
): BuiltAnalyticsGraph {
  const directed = options.directed ?? true;
  const useWeight = options.useWeight ?? true;
  const filtered = filterEdges(edges, options);
  const nodeIds = nodes.map((node) => node.id);
  const nodeSet = new Set(nodeIds);

  const outBuckets = new Map<string, AnalyticsAdjacencyEdge[]>();
  const inBuckets = new Map<string, AnalyticsAdjacencyEdge[]>();
  for (const id of nodeIds) {
    outBuckets.set(id, []);
    inBuckets.set(id, []);
  }

  for (const edge of filtered) {
    if (!nodeSet.has(edge.source) || !nodeSet.has(edge.target)) {
      continue;
    }
    const weight =
      useWeight && edge.weight !== undefined && Number.isFinite(edge.weight)
        ? edge.weight
        : 1;
    const link: AnalyticsAdjacencyEdge = { target: edge.target, weight };
    outBuckets.get(edge.source)!.push(link);
    inBuckets.get(edge.target)!.push({
      target: edge.source,
      weight,
    });
    // Una relación sin dirección se recorre en ambos sentidos en cualquier modo.
    if ((!directed || edge.directed === false) && edge.source !== edge.target) {
      outBuckets.get(edge.target)!.push({ target: edge.source, weight });
      inBuckets.get(edge.source)!.push({ target: edge.target, weight });
    }
  }

  return {
    directed,
    useWeight,
    nodeIds,
    edges: filtered,
    outNeighbors: outBuckets,
    inNeighbors: inBuckets,
  };
}

export function freezeNodeSnapshot(
  nodes: readonly AnalyticsGraphNode[],
): AnalyticsGraphNode[] {
  return nodes.map((node) => ({ id: node.id }));
}

export function freezeEdgeSnapshot(
  edges: readonly AnalyticsGraphEdge[],
): AnalyticsGraphEdge[] {
  return edges.map((edge) => ({
    ...(edge.id === undefined ? {} : { id: edge.id }),
    source: edge.source,
    target: edge.target,
    ...(edge.type === undefined ? {} : { type: edge.type }),
    ...(edge.directed === undefined ? {} : { directed: edge.directed }),
    ...(edge.weight === undefined ? {} : { weight: edge.weight }),
  }));
}

export function snapshotAnalyticsGraph(
  nodes: readonly AnalyticsGraphNode[],
  edges: readonly AnalyticsGraphEdge[],
  options: AnalyticsAlgorithmOptions = {},
): BuiltAnalyticsGraph {
  return buildAnalyticsGraph(
    freezeNodeSnapshot(nodes),
    freezeEdgeSnapshot(edges),
    options,
  );
}
