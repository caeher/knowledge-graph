import type {
  Community,
  GraphEdge,
  GraphNode,
  GraphSnapshot,
  Provenance,
} from '@caeher/knowledge-graph-graph-model';

export interface SerializationLoss {
  readonly code: string;
  readonly message: string;
}

export interface SerializationReport {
  readonly losses: readonly SerializationLoss[];
}

export type NodeMetricsMap = Readonly<
  Record<string, Readonly<Record<string, number>>>
>;

export interface GexfPosition {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}

export interface GexfVisuals {
  readonly positions?: { readonly [nodeId: string]: GexfPosition };
  readonly colors?: { readonly [nodeId: string]: string };
  readonly sizes?: { readonly [nodeId: string]: number };
}

export interface GexfExportOptions {
  readonly nodeIds?: readonly string[];
  readonly includeCommunities?: boolean;
  readonly includeProvenance?: boolean;
  readonly includeMetrics?: boolean;
  readonly metrics?: NodeMetricsMap;
  readonly visuals?: GexfVisuals;
}

function withoutProvenanceNode(node: GraphNode): GraphNode {
  if (node.provenance.length === 0) {
    return node;
  }
  const { content, ...rest } = node;
  const next = { ...rest, provenance: [] as readonly Provenance[] };
  if (content === undefined) {
    return next;
  }
  return { ...next, content };
}

function withoutProvenanceEdge(edge: GraphEdge): GraphEdge {
  if (edge.provenance.length === 0) {
    return edge;
  }
  return { ...edge, provenance: [] };
}

export function filterSnapshot(
  snapshot: GraphSnapshot,
  options: GexfExportOptions,
): { readonly snapshot: GraphSnapshot; readonly report: SerializationReport } {
  const losses: SerializationLoss[] = [];
  const allowed =
    options.nodeIds === undefined ? undefined : new Set(options.nodeIds);
  const nodes = snapshot.nodes.filter(
    (node) => allowed === undefined || allowed.has(node.id),
  );
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges = snapshot.edges.filter(
    (edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target),
  );
  const includeCommunities = options.includeCommunities !== false;
  const includeProvenance = options.includeProvenance !== false;
  let communities: readonly Community[] = [];
  if (includeCommunities) {
    communities = snapshot.communities.map((community) => ({
      ...community,
      memberNodeIds: community.memberNodeIds.filter((id) => nodeIds.has(id)),
    }));
  } else if (snapshot.communities.length > 0) {
    losses.push({
      code: 'communities-omitted',
      message: 'Communities were excluded from this GEXF export.',
    });
  }
  const strippedNodes = includeProvenance
    ? nodes
    : nodes.map(withoutProvenanceNode);
  const strippedEdges = includeProvenance
    ? edges
    : edges.map(withoutProvenanceEdge);
  if (!includeProvenance) {
    const dropped =
      nodes.some((node) => node.provenance.length > 0) ||
      edges.some((edge) => edge.provenance.length > 0);
    if (dropped) {
      losses.push({
        code: 'provenance-omitted',
        message: 'Provenance records were excluded from this GEXF export.',
      });
    }
  }
  if (options.includeMetrics === false && options.metrics !== undefined) {
    losses.push({
      code: 'metrics-omitted',
      message: 'Metrics were excluded from this GEXF export.',
    });
  }
  return {
    snapshot: {
      metadata: snapshot.metadata,
      nodes: strippedNodes,
      edges: strippedEdges,
      communities,
    },
    report: { losses },
  };
}
