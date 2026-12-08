import {
  canonicalizeJsonValue,
  serializeCanonicalJson,
  sha256Hex,
} from '@caeher/knowledge-graph-graph-model';
import type {
  AnalyticsGraphEdge,
  AnalyticsGraphNode,
} from '@caeher/knowledge-graph-contracts';

export async function computeAnalyticsGraphFingerprint(
  nodes: readonly AnalyticsGraphNode[],
  edges: readonly AnalyticsGraphEdge[],
): Promise<string> {
  const payload = canonicalizeJsonValue({
    nodes: [...nodes]
      .map((node) => ({ id: node.id }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    edges: [...edges]
      .map((edge) => ({
        source: edge.source,
        target: edge.target,
        type: edge.type ?? null,
        directed: edge.directed ?? true,
        weight: edge.weight ?? 1,
      }))
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
  });
  return sha256Hex(serializeCanonicalJson(payload));
}
