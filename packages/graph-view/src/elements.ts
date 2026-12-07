import type {
  GraphSnapshot,
  GraphNode,
  GraphEdge,
  Community,
} from '@knowledge-graph/graph-model';

import type {
  GraphViewCommunity,
  GraphViewEdge,
  GraphViewElements,
  GraphViewNode,
} from './types.js';

export type NodeMetricsMap = Readonly<
  Record<string, Readonly<Record<string, number>>>
>;

function firstCommunityByNode(
  communities: readonly Community[],
): Map<string, string> {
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

function copyMetrics(
  node: GraphNode,
  extra: NodeMetricsMap | undefined,
): { readonly [key: string]: number } {
  const metrics: { [key: string]: number } = { weight: node.weight };
  const extraForNode = extra?.[node.id];
  if (extraForNode !== undefined) {
    for (const [key, value] of Object.entries(extraForNode)) {
      if (Number.isFinite(value)) {
        metrics[key] = value;
      }
    }
  }
  return metrics;
}

function copyNode(
  node: GraphNode,
  communityByNode: ReadonlyMap<string, string>,
  extra: NodeMetricsMap | undefined,
): GraphViewNode {
  const communityId = communityByNode.get(node.id);
  const base = {
    id: node.id,
    type: node.type,
    label: node.label,
    weight: node.weight,
    metrics: copyMetrics(node, extra),
  };
  if (communityId === undefined) {
    return base;
  }
  return { ...base, communityId };
}

function copyEdge(edge: GraphEdge): GraphViewEdge {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: edge.type,
    weight: edge.weight,
    directed: edge.directed,
  };
}

function copyCommunity(community: Community): GraphViewCommunity {
  const base = {
    id: community.id,
    memberNodeIds: [...community.memberNodeIds],
  };
  if (community.label === undefined) {
    return base;
  }
  return { ...base, label: community.label };
}

export function copyElements(
  snapshot: GraphSnapshot,
  nodeMetrics?: NodeMetricsMap,
): GraphViewElements {
  const communityByNode = firstCommunityByNode(snapshot.communities);
  return {
    nodes: snapshot.nodes.map((node) =>
      copyNode(node, communityByNode, nodeMetrics),
    ),
    edges: snapshot.edges.map(copyEdge),
    communities: snapshot.communities.map(copyCommunity),
  };
}
