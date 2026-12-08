import { compareIds } from '@caeher/knowledge-graph-contracts';
import type {
  CommunityGraphEdge,
  CommunityGraphNode,
} from '@caeher/knowledge-graph-contracts';
import {
  canonicalizeJsonValue,
  serializeCanonicalJson,
  sha256Hex,
} from '@caeher/knowledge-graph-graph-model';

export async function computeCommunityGraphFingerprint(
  nodes: readonly CommunityGraphNode[],
  edges: readonly CommunityGraphEdge[],
): Promise<string> {
  const payload = canonicalizeJsonValue({
    nodes: [...nodes]
      .map((node) => ({ id: node.id }))
      .sort((a, b) => compareIds(a.id, b.id)),
    edges: [...edges]
      .map((edge) => ({
        source: edge.source,
        target: edge.target,
        type: edge.type ?? null,
        directed: edge.directed ?? true,
        weight: edge.weight ?? 1,
      }))
      .sort((a, b) => compareIds(JSON.stringify(a), JSON.stringify(b))),
  });
  return sha256Hex(serializeCanonicalJson(payload));
}
