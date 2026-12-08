import type {
  Community,
  GraphEdge,
  GraphNode,
  GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';
import {
  normalizeEdgeInput,
  normalizeNodeInput,
} from '@caeher/knowledge-graph-graph-model';
import { widestFirst } from './filters.js';
import { compareIds } from './ids.js';

export const COMMUNITY_AGGREGATE_PREFIX = 'community:';

export function communityAggregateNodeId(communityId: string): string {
  return `${COMMUNITY_AGGREGATE_PREFIX}${communityId}`;
}

export function communityIdFromAggregateNodeId(
  nodeId: string,
): string | undefined {
  return nodeId.startsWith(COMMUNITY_AGGREGATE_PREFIX)
    ? nodeId.slice(COMMUNITY_AGGREGATE_PREFIX.length)
    : undefined;
}

export function buildAggregateNode(
  community: Community,
  members: readonly GraphNode[],
): GraphNode {
  const weight = members.reduce((sum, node) => sum + node.weight, 0);
  return normalizeNodeInput({
    id: communityAggregateNodeId(community.id),
    type: 'community',
    label: community.label ?? community.id,
    weight,
    metadata: {
      kind: 'community-aggregate',
      communityId: community.id,
      memberNodeIds: [...community.memberNodeIds],
    },
  });
}

interface MappedEdge {
  readonly source: string;
  readonly target: string;
  readonly edge: GraphEdge;
}

function summarizeGroup(group: readonly MappedEdge[]): GraphEdge {
  const { source, target, edge } = group[0]!;
  const key = [source, target, edge.type, edge.directed ? 'out' : 'both'];
  return normalizeEdgeInput({
    id: `agg:${key.map(encodeURIComponent).join(':')}`,
    source,
    target,
    type: edge.type,
    directed: edge.directed,
    weight: group.reduce((sum, item) => sum + item.edge.weight, 0),
    confidence: Math.max(...group.map((item) => item.edge.confidence)),
    metadata: {
      kind: 'community-aggregate',
      edgeIds: group.map((item) => item.edge.id),
    },
  });
}

/** Resume las relaciones de un agregado; las demás se entregan sin cambios. */
export function summarizeMappedEdges(
  mapped: readonly MappedEdge[],
): readonly GraphEdge[] {
  const groups = new Map<string, MappedEdge[]>();
  const edges: GraphEdge[] = [];
  for (const item of mapped) {
    const { edge } = item;
    if (item.source === edge.source && item.target === edge.target) {
      edges.push(edge);
      continue;
    }
    // Sin dirección, A–B y B–A son la misma relación.
    const [source, target] =
      edge.directed || compareIds(item.source, item.target) <= 0
        ? [item.source, item.target]
        : [item.target, item.source];
    const key = JSON.stringify([source, target, edge.type, edge.directed]);
    const group = groups.get(key) ?? [];
    group.push({ source, target, edge });
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    edges.push(summarizeGroup(group));
  }
  return edges.sort((left, right) => compareIds(left.id, right.id));
}

export function collapsedMembership(
  snapshot: GraphSnapshot,
  collapsedCommunityIds: ReadonlySet<string>,
  visibleNodeIds: ReadonlySet<string>,
): {
  readonly memberToAggregate: ReadonlyMap<string, string>;
  readonly aggregates: readonly GraphNode[];
} {
  const memberToAggregate = new Map<string, string>();
  const aggregates: GraphNode[] = [];
  const nodesById = new Map(snapshot.nodes.map((node) => [node.id, node]));
  // En una jerarquía, la comunidad más amplia absorbe a las que contiene.
  for (const community of widestFirst(snapshot.communities)) {
    if (!collapsedCommunityIds.has(community.id)) {
      continue;
    }
    const members = community.memberNodeIds
      .map((id) => nodesById.get(id))
      .filter((node): node is GraphNode => {
        return (
          node !== undefined &&
          visibleNodeIds.has(node.id) &&
          !memberToAggregate.has(node.id)
        );
      });
    if (members.length === 0) {
      continue;
    }
    const aggregateId = communityAggregateNodeId(community.id);
    for (const member of members) {
      memberToAggregate.set(member.id, aggregateId);
    }
    aggregates.push(buildAggregateNode(community, members));
  }
  return { memberToAggregate, aggregates };
}
