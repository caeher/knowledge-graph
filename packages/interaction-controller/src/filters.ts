import type {
  Community,
  GraphEdge,
  GraphNode,
  Provenance,
  ProvenanceOrigin,
} from '@knowledge-graph/graph-model';

import { inRange } from './range.js';
import type { InteractionFilters, InteractionNumericRange } from './types.js';

export function communityByNodeId(
  communities: readonly Community[],
): ReadonlyMap<string, string> {
  const assigned = new Map<string, string>();
  const ordered = [...communities].sort((left, right) =>
    left.id.localeCompare(right.id),
  );
  for (const community of ordered) {
    for (const nodeId of community.memberNodeIds) {
      if (!assigned.has(nodeId)) {
        assigned.set(nodeId, community.id);
      }
    }
  }
  return assigned;
}

function matchesOrigin(
  provenance: readonly Provenance[],
  origins: readonly ProvenanceOrigin[],
): boolean {
  if (origins.length === 0) {
    return true;
  }
  const allowed = new Set(origins);
  return provenance.some((entry) => allowed.has(entry.origin));
}

function confidenceValue(
  provenance: readonly Provenance[],
  fallback: number,
): number {
  let max: number | undefined;
  for (const entry of provenance) {
    if (entry.confidence === undefined) {
      continue;
    }
    max = max === undefined ? entry.confidence : Math.max(max, entry.confidence);
  }
  return max ?? fallback;
}

function matchesConfidence(
  value: number,
  range: InteractionNumericRange,
): boolean {
  return inRange(value, range);
}

export function nodePassesFilters(
  node: GraphNode,
  filters: InteractionFilters,
  hiddenNodeIds: ReadonlySet<string>,
  communityByNode: ReadonlyMap<string, string>,
): boolean {
  if (hiddenNodeIds.has(node.id)) {
    return false;
  }
  if (filters.nodeTypes.length > 0 && !filters.nodeTypes.includes(node.type)) {
    return false;
  }
  if (filters.nodeIds.length > 0 && !filters.nodeIds.includes(node.id)) {
    return false;
  }
  if (filters.communityIds.length > 0) {
    const communityId = communityByNode.get(node.id);
    if (
      communityId === undefined ||
      !filters.communityIds.includes(communityId)
    ) {
      return false;
    }
  }
  if (!inRange(node.weight, filters.weight)) {
    return false;
  }
  if (!matchesOrigin(node.provenance, filters.origins)) {
    return false;
  }
  if (
    !matchesConfidence(confidenceValue(node.provenance, 1), filters.confidence)
  ) {
    return false;
  }
  return true;
}

export function edgePassesFilters(
  edge: GraphEdge,
  filters: InteractionFilters,
): boolean {
  if (filters.edgeTypes.length > 0 && !filters.edgeTypes.includes(edge.type)) {
    return false;
  }
  if (!inRange(edge.weight, filters.weight)) {
    return false;
  }
  if (!matchesConfidence(edge.confidence, filters.confidence)) {
    return false;
  }
  if (!matchesOrigin(edge.provenance, filters.origins)) {
    return false;
  }
  return true;
}

export function isInterCommunityEdge(
  sourceId: string,
  targetId: string,
  communityByNode: ReadonlyMap<string, string>,
): boolean {
  const sourceCommunity = communityByNode.get(sourceId);
  const targetCommunity = communityByNode.get(targetId);
  if (sourceCommunity === undefined || targetCommunity === undefined) {
    return false;
  }
  return sourceCommunity !== targetCommunity;
}
