import {
  canonicalizeJsonValue,
  serializeCanonicalJson,
  type GraphEdge,
  type GraphNode,
  type JsonValue,
  type Provenance,
} from '@caeher/knowledge-graph-graph-model';

function provenancePayload(item: Provenance): JsonValue {
  return {
    origin: item.origin,
    ...(item.provider === undefined ? {} : { provider: item.provider }),
    ...(item.method === undefined ? {} : { method: item.method }),
    ...(item.confidence === undefined ? {} : { confidence: item.confidence }),
    ...(item.documentId === undefined ? {} : { documentId: item.documentId }),
    ...(item.chunkId === undefined ? {} : { chunkId: item.chunkId }),
    ...(item.textRange === undefined
      ? {}
      : {
          textRange: {
            start: item.textRange.start,
            end: item.textRange.end,
          },
        }),
  };
}

function sortedProvenance(items: readonly Provenance[]): JsonValue {
  return [...items]
    .map((item) => provenancePayload(item))
    .sort((left, right) =>
      serializeCanonicalJson(left).localeCompare(serializeCanonicalJson(right)),
    );
}

export function graphNodeFingerprint(node: GraphNode): string {
  return serializeCanonicalJson(
    canonicalizeJsonValue({
      id: node.id,
      type: node.type,
      label: node.label,
      aliases: [...node.aliases].sort(),
      ...(node.content === undefined ? {} : { content: node.content }),
      weight: node.weight,
      properties: node.properties,
      metadata: node.metadata,
      provenance: sortedProvenance(node.provenance),
    }),
  );
}

export function graphEdgeFingerprint(edge: GraphEdge): string {
  return serializeCanonicalJson(
    canonicalizeJsonValue({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: edge.type,
      directed: edge.directed,
      weight: edge.weight,
      confidence: edge.confidence,
      properties: edge.properties,
      metadata: edge.metadata,
      provenance: sortedProvenance(edge.provenance),
    }),
  );
}
