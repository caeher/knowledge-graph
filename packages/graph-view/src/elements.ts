import type {
  GraphSnapshot,
  GraphNode,
  GraphEdge,
  Community,
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import type {
  GraphViewCommunity,
  GraphViewEdge,
  GraphViewElements,
  GraphViewNode,
} from './types.js';

export type NodeMetricsMap = Readonly<
  Record<string, Readonly<Record<string, number>>>
>;

function compareIds(left: string, right: string): number {
  return left < right ? -1 : Number(left > right);
}

function levelOf(community: Community): number {
  const level = community.properties['level'];
  return typeof level === 'number' ? level : 0;
}

/**
 * Una jerarquía incluye a cada nodo en una comunidad por nivel: se usa la más
 * amplia para que todos se coloreen con el mismo criterio.
 */
function communityByNodeId(
  communities: readonly Community[],
): Map<string, string> {
  const assigned = new Map<string, string>();
  const ordered = [...communities].sort(
    (left, right) =>
      levelOf(right) - levelOf(left) || compareIds(left.id, right.id),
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

function isRecord(value: JsonValue | undefined): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Métricas que `graph.analyze()` deja en `metadata.analytics`. */
function storedMetrics(node: GraphNode): [string, JsonValue | undefined][] {
  const analytics = node.metadata['analytics'];
  return isRecord(analytics)
    ? Object.entries(analytics).map(([metric, annotation]) => [
        metric,
        isRecord(annotation) ? annotation['value'] : annotation,
      ])
    : [];
}

function copyMetrics(
  node: GraphNode,
  extra: NodeMetricsMap | undefined,
): { readonly [key: string]: number } {
  const metrics: { [key: string]: number } = { weight: node.weight };
  for (const [key, value] of [
    ...storedMetrics(node),
    ...Object.entries(extra?.[node.id] ?? {}),
  ]) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      metrics[key] = value;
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
  const communityByNode = communityByNodeId(snapshot.communities);
  return {
    nodes: snapshot.nodes.map((node) =>
      copyNode(node, communityByNode, nodeMetrics),
    ),
    edges: snapshot.edges.map(copyEdge),
    communities: snapshot.communities.map(copyCommunity),
  };
}
