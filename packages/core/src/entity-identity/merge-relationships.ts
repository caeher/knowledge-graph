import {
  deriveEdgeId,
  normalizeEdgeInput,
  type GraphEdge,
} from '@caeher/knowledge-graph-graph-model';

function uniqueProvenance(
  edges: readonly GraphEdge[],
): GraphEdge['provenance'] {
  const provenance = new Map<string, GraphEdge['provenance'][number]>();
  for (const edge of edges) {
    for (const item of edge.provenance) {
      provenance.set(JSON.stringify(item), item);
    }
  }
  return [...provenance.values()];
}

/** Une relaciones equivalentes; en caso de conflicto gana la primera. */
export function mergeEdgesGroup(edges: readonly GraphEdge[]): GraphEdge {
  const first = edges[0]!;
  if (edges.length === 1) {
    return first;
  }
  const reversed = [...edges].reverse();
  return normalizeEdgeInput({
    ...first,
    properties: Object.assign({}, ...reversed.map((edge) => edge.properties)),
    metadata: Object.assign({}, ...reversed.map((edge) => edge.metadata)),
    provenance: uniqueProvenance(edges),
    weight: Math.max(...edges.map((edge) => edge.weight)),
    confidence: Math.max(...edges.map((edge) => edge.confidence)),
    createdAt: edges.map((edge) => edge.createdAt).sort()[0]!,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Reescribe los extremos de una relación y deriva su id. Devuelve `undefined`
 * si la fusión la convierte en un bucle; los bucles originales se conservan.
 */
export async function redirectEdge(
  edge: GraphEdge,
  resolve: (id: string) => string,
): Promise<GraphEdge | undefined> {
  const source = resolve(edge.source);
  const target = resolve(edge.target);
  if (source === target && edge.source !== edge.target) {
    return undefined;
  }
  const id = await deriveEdgeId({
    sourceId: source,
    targetId: target,
    type: edge.type,
    directed: edge.directed,
  });
  return normalizeEdgeInput({ ...edge, id, source, target });
}

export async function buildMergedEdges(
  incidentEdges: readonly GraphEdge[],
  redirectMap: ReadonlyMap<string, string>,
): Promise<{
  readonly edges: readonly GraphEdge[];
  readonly removedEdgeIds: readonly string[];
}> {
  const groups = new Map<string, GraphEdge[]>();
  for (const edge of incidentEdges) {
    const redirected = await redirectEdge(
      edge,
      (id) => redirectMap.get(id) ?? id,
    );
    if (redirected === undefined) {
      continue;
    }
    const bucket = groups.get(redirected.id);
    if (bucket === undefined) {
      groups.set(redirected.id, [redirected]);
    } else {
      bucket.push(redirected);
    }
  }
  return {
    edges: [...groups.values()].map(mergeEdgesGroup),
    removedEdgeIds: incidentEdges.map((edge) => edge.id),
  };
}
