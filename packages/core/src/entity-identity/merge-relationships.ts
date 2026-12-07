import { deriveEdgeId, normalizeEdgeInput, type GraphEdge } from '@knowledge-graph/graph-model';

function uniqueProvenance(edges: readonly GraphEdge[]): GraphEdge['provenance'] {
  const provenance = [];
  const seen = new Set<string>();
  for (const edge of edges) {
    for (const item of edge.provenance) {
      const key = JSON.stringify(item);
      if (!seen.has(key)) {
        seen.add(key);
        provenance.push(item);
      }
    }
  }
  return provenance;
}

function mergeEdgesGroup(edges: readonly GraphEdge[]): GraphEdge {
  const [first] = edges;
  const provenance = uniqueProvenance(edges);
  const weight = edges.reduce(
    (max, edge) => Math.max(max, edge.weight),
    first!.weight,
  );
  const confidence = edges.reduce(
    (max, edge) => Math.max(max, edge.confidence),
    first!.confidence,
  );
  const createdAt = edges
    .map((edge) => edge.createdAt)
    .sort()[0]!;
  const now = new Date().toISOString();
  return normalizeEdgeInput({
    ...first!,
    provenance,
    weight,
    confidence,
    createdAt,
    updatedAt: now,
  });
}

export async function buildMergedEdges(
  incidentEdges: readonly GraphEdge[],
  redirectMap: ReadonlyMap<string, string>,
): Promise<{
  readonly edges: readonly GraphEdge[];
  readonly removedEdgeIds: readonly string[];
}> {
  const removedEdgeIds = incidentEdges.map((edge) => edge.id);
  const redirected: GraphEdge[] = [];

  for (const edge of incidentEdges) {
    const source = redirectMap.get(edge.source) ?? edge.source;
    const target = redirectMap.get(edge.target) ?? edge.target;
    if (source === target) {
      continue;
    }
    const directed = edge.directed;
    const id = await deriveEdgeId({
      sourceId: source,
      targetId: target,
      type: edge.type,
      directed,
    });
    redirected.push(
      normalizeEdgeInput({
        ...edge,
        id,
        source,
        target,
        directed,
      }),
    );
  }

  const groups = new Map<string, GraphEdge[]>();
  for (const edge of redirected) {
    const key = edge.id;
    const bucket = groups.get(key) ?? [];
    bucket.push(edge);
    groups.set(key, bucket);
  }

  return {
    edges: [...groups.values()].map((group) => mergeEdgesGroup(group)),
    removedEdgeIds,
  };
}