import type { GraphEdge } from '@caeher/knowledge-graph-graph-model';

import { isProtectedRelationship } from './is-protected-relationship.js';
import type { RelationshipPruningConfig } from './relationship-engine-types.js';

export interface RelationshipPruningResult {
  readonly kept: readonly GraphEdge[];
  readonly prunedIds: readonly string[];
}

interface ScoredEdge {
  readonly edge: GraphEdge;
  readonly mutualRank: number;
  readonly confidence: number;
  readonly weight: number;
}

function edgePairKey(edge: GraphEdge): string {
  return `${edge.source}\0${edge.target}\0${edge.type}`;
}

function buildMutualRank(
  edges: readonly GraphEdge[],
  preferMutual: boolean,
): ReadonlyMap<string, number> {
  const ranks = new Map<string, number>();
  if (!preferMutual) {
    return ranks;
  }
  const forward = new Set<string>();
  const backward = new Set<string>();
  for (const edge of edges) {
    forward.add(edgePairKey(edge));
    backward.add(`${edge.target}\0${edge.source}\0${edge.type}`);
  }
  for (const edge of edges) {
    const isMutual = backward.has(edgePairKey(edge));
    ranks.set(edge.id, isMutual ? 1 : 0);
  }
  return ranks;
}

function compareEdgesForRetention(a: ScoredEdge, b: ScoredEdge): number {
  if (a.mutualRank !== b.mutualRank) {
    return b.mutualRank - a.mutualRank;
  }
  if (a.confidence !== b.confidence) {
    return b.confidence - a.confidence;
  }
  if (a.weight !== b.weight) {
    return b.weight - a.weight;
  }
  return a.edge.id.localeCompare(b.edge.id);
}

function compareEdgesForRemoval(a: ScoredEdge, b: ScoredEdge): number {
  return compareEdgesForRetention(b, a);
}

function scoreEdge(
  edge: GraphEdge,
  mutualRanks: ReadonlyMap<string, number>,
): ScoredEdge {
  return {
    edge,
    mutualRank: mutualRanks.get(edge.id) ?? 0,
    confidence: edge.confidence,
    weight: edge.weight,
  };
}

function pruneByLimit(
  incident: readonly ScoredEdge[],
  limit: number,
): { readonly kept: ScoredEdge[]; readonly removed: ScoredEdge[] } {
  const protectedEdges = incident.filter((entry) =>
    isProtectedRelationship(entry.edge),
  );
  const candidates = incident.filter(
    (entry) => !isProtectedRelationship(entry.edge),
  );
  const slots = Math.max(limit - protectedEdges.length, 0);
  if (candidates.length <= slots) {
    return { kept: [...protectedEdges, ...candidates], removed: [] };
  }
  const sorted = [...candidates].sort(compareEdgesForRetention);
  const keptCandidates = sorted.slice(0, slots);
  const removed = sorted.slice(slots).sort(compareEdgesForRemoval);
  return { kept: [...protectedEdges, ...keptCandidates], removed };
}

function groupIncidents(edges: readonly GraphEdge[]): Map<string, GraphEdge[]> {
  const byNode = new Map<string, GraphEdge[]>();
  const add = (nodeId: string, edge: GraphEdge) => {
    const bucket = byNode.get(nodeId) ?? [];
    bucket.push(edge);
    byNode.set(nodeId, bucket);
  };
  for (const edge of edges) {
    add(edge.source, edge);
    add(edge.target, edge);
  }
  return byNode;
}

export function pruneRelationships(
  edges: readonly GraphEdge[],
  config: RelationshipPruningConfig | undefined,
): RelationshipPruningResult {
  if (
    config === undefined ||
    (config.maxPerNode === undefined &&
      (config.maxPerNodeByType === undefined ||
        Object.keys(config.maxPerNodeByType).length === 0))
  ) {
    return { kept: edges, prunedIds: [] };
  }

  const mutualRanks = buildMutualRank(
    edges,
    config.preferMutualNeighbors ?? false,
  );
  const removable = new Set<string>();
  const byNode = groupIncidents(edges);

  for (const [nodeId, incident] of byNode) {
    void nodeId;
    const scored = incident.map((edge) => scoreEdge(edge, mutualRanks));

    if (config.maxPerNode !== undefined) {
      const { removed } = pruneByLimit(scored, config.maxPerNode);
      for (const entry of removed) {
        removable.add(entry.edge.id);
      }
    }

    if (config.maxPerNodeByType !== undefined) {
      const byType = new Map<string, ScoredEdge[]>();
      for (const entry of scored) {
        if (removable.has(entry.edge.id)) {
          continue;
        }
        const bucket = byType.get(entry.edge.type) ?? [];
        bucket.push(entry);
        byType.set(entry.edge.type, bucket);
      }
      for (const [type, group] of byType) {
        const limit = config.maxPerNodeByType[type];
        if (limit === undefined) {
          continue;
        }
        const { removed } = pruneByLimit(group, limit);
        for (const entry of removed) {
          removable.add(entry.edge.id);
        }
      }
    }
  }

  const kept = edges.filter((edge) => !removable.has(edge.id));
  return { kept, prunedIds: [...removable].sort() };
}
