import type {
  Community,
  GraphEdge,
  GraphNode,
  GraphSnapshot,
} from '@knowledge-graph/graph-model';
import {
  normalizeEdgeInput,
  normalizeNodeInput,
} from '@knowledge-graph/graph-model';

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
  const first = group[0];
  if (first === undefined) {
    throw new Error('Cannot summarize an empty edge group.');
  }
  if (
    group.length === 1 &&
    first.source === first.edge.source &&
    first.target === first.edge.target
  ) {
    return first.edge;
  }
  const directed = group.every((item) => item.edge.directed);
  const weight = group.reduce((sum, item) => sum + item.edge.weight, 0);
  const confidence = group.reduce(
    (max, item) => Math.max(max, item.edge.confidence),
    0,
  );
  return normalizeEdgeInput({
    id: `agg:${first.source}:${first.target}:${first.edge.type}`,
    source: first.source,
    target: first.target,
    type: first.edge.type,
    directed,
    weight,
    confidence,
    metadata: {
      kind: 'community-aggregate',
      edgeIds: group.map((item) => item.edge.id),
    },
  });
}

export function summarizeMappedEdges(
  mapped: readonly MappedEdge[],
): readonly GraphEdge[] {
  const groups = new Map<string, MappedEdge[]>();
  for (const item of mapped) {
    const key = `${item.source}\0${item.target}\0${item.edge.type}`;
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [item]);
    } else {
      group.push(item);
    }
  }
  const edges: GraphEdge[] = [];
  for (const group of groups.values()) {
    edges.push(summarizeGroup(group));
  }
  return edges.sort((left, right) => left.id.localeCompare(right.id));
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
  for (const community of snapshot.communities) {
    if (!collapsedCommunityIds.has(community.id)) {
      continue;
    }
    const members = community.memberNodeIds
      .map((id) => nodesById.get(id))
      .filter((node): node is GraphNode => {
        return node !== undefined && visibleNodeIds.has(node.id);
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
