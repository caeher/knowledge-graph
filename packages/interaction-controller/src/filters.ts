import type {
  Community,
  GraphEdge,
  GraphNode,
  Provenance,
  ProvenanceOrigin,
} from '@caeher/knowledge-graph-graph-model';

import { inRange } from './range.js';
import type { InteractionFilters, InteractionNumericRange } from './types.js';
import { compareIds } from './ids.js';

function levelOf(community: Community): number {
  const level = community.properties['level'];
  return typeof level === 'number' ? level : 0;
}

/** Las comunidades de nivel superior van antes que las que contienen. */
export function widestFirst(
  communities: readonly Community[],
): readonly Community[] {
  return [...communities].sort(
    (left, right) =>
      levelOf(right) - levelOf(left) || compareIds(left.id, right.id),
  );
}

/** Miembros de las comunidades pedidas, o `undefined` si no se filtra. */
export function communityMembers(
  communities: readonly Community[],
  communityIds: readonly string[],
): ReadonlySet<string> | undefined {
  return communityIds.length === 0
    ? undefined
    : new Set(
        communities
          .filter((community) => communityIds.includes(community.id))
          .flatMap((community) => community.memberNodeIds),
      );
}

export function communityByNodeId(
  communities: readonly Community[],
): ReadonlyMap<string, string> {
  const assigned = new Map<string, string>();
  for (const community of widestFirst(communities)) {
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
    max =
      max === undefined ? entry.confidence : Math.max(max, entry.confidence);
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
  members: ReadonlySet<string> | undefined,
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
  if (members !== undefined && !members.has(node.id)) {
    return false;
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
