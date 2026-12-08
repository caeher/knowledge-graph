import type {
  Community,
  GraphEdge,
  GraphNode,
  GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';

import {
  collapsedMembership,
  communityAggregateNodeId,
  summarizeMappedEdges,
} from './collapse.js';
import {
  communityByNodeId,
  communityMembers,
  edgePassesFilters,
  isInterCommunityEdge,
  nodePassesFilters,
} from './filters.js';
import { neighborhoodNodeIds } from './neighborhood.js';
import { centroidOf, filterPositionsToIds } from './positions.js';
import type { InteractionProjection, InteractionState } from './types.js';
import { compareIds } from './ids.js';

function sortById<T extends { readonly id: string }>(items: readonly T[]): T[] {
  return [...items].sort((left, right) => compareIds(left.id, right.id));
}

function hiddenSet(state: InteractionState): ReadonlySet<string> {
  return new Set(state.hiddenNodeIds);
}

function projectCommunities(
  snapshot: GraphSnapshot,
  visibleNodeIds: ReadonlySet<string>,
  collapsed: ReadonlySet<string>,
): readonly Community[] {
  const communities: Community[] = [];
  for (const community of snapshot.communities) {
    if (collapsed.has(community.id)) {
      const aggregateId = communityAggregateNodeId(community.id);
      if (!visibleNodeIds.has(aggregateId)) {
        continue;
      }
      communities.push({
        ...community,
        memberNodeIds: [aggregateId],
      });
      continue;
    }
    const members = community.memberNodeIds.filter((id) =>
      visibleNodeIds.has(id),
    );
    if (members.length === 0) {
      continue;
    }
    communities.push({
      ...community,
      memberNodeIds: members,
    });
  }
  return communities;
}

function dropIsolated(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
} {
  const connected = new Set<string>();
  for (const edge of edges) {
    connected.add(edge.source);
    connected.add(edge.target);
  }
  const keptNodes = nodes.filter((node) => connected.has(node.id));
  const keptIds = new Set(keptNodes.map((node) => node.id));
  const keptEdges = edges.filter(
    (edge) => keptIds.has(edge.source) && keptIds.has(edge.target),
  );
  return { nodes: keptNodes, edges: keptEdges };
}

/**
 * Proyección visible derivada del grafo y del estado. No muta `snapshot`.
 * Toda relación del resultado tiene ambos extremos en el conjunto visible.
 */
export function projectVisibleGraph(
  snapshot: GraphSnapshot,
  state: InteractionState,
): InteractionProjection {
  const communityByNode = communityByNodeId(snapshot.communities);
  const members = communityMembers(
    snapshot.communities,
    state.filters.communityIds,
  );
  const hidden = hiddenSet(state);
  const collapsed = new Set(state.collapsedCommunityIds);
  const localIds =
    state.focusNodeId === null
      ? undefined
      : neighborhoodNodeIds(
          {
            ...snapshot,
            edges: snapshot.edges.filter((edge) =>
              edgePassesFilters(edge, state.filters),
            ),
          },
          [state.focusNodeId],
          state.depth,
          state.expandedNodeIds,
        );

  const passing = snapshot.nodes.filter((node) => {
    if (localIds !== undefined && !localIds.has(node.id)) {
      return false;
    }
    return nodePassesFilters(node, state.filters, hidden, members);
  });
  const passingIds = new Set(passing.map((node) => node.id));
  const { memberToAggregate, aggregates } = collapsedMembership(
    snapshot,
    collapsed,
    passingIds,
  );

  const visibleNodes = sortById([
    ...passing.filter((node) => !memberToAggregate.has(node.id)),
    ...aggregates,
  ]);
  const visibleIds = new Set(visibleNodes.map((node) => node.id));

  const mapped = [];
  for (const edge of snapshot.edges) {
    if (!edgePassesFilters(edge, state.filters)) {
      continue;
    }
    if (
      !state.showInterCommunityEdges &&
      isInterCommunityEdge(edge.source, edge.target, communityByNode)
    ) {
      continue;
    }
    const source = memberToAggregate.get(edge.source) ?? edge.source;
    const target = memberToAggregate.get(edge.target) ?? edge.target;
    if (source === target && memberToAggregate.has(edge.source)) {
      continue;
    }
    if (!visibleIds.has(source) || !visibleIds.has(target)) {
      continue;
    }
    mapped.push({ source, target, edge });
  }

  let edges = summarizeMappedEdges(mapped);
  let nodes: readonly GraphNode[] = visibleNodes;
  if (!state.showIsolatedNodes) {
    const trimmed = dropIsolated(nodes, edges);
    nodes = trimmed.nodes;
    edges = trimmed.edges;
  }

  const finalNodeIds = new Set(nodes.map((node) => node.id));
  const finalEdges = edges.filter(
    (edge) => finalNodeIds.has(edge.source) && finalNodeIds.has(edge.target),
  );
  const communities = projectCommunities(snapshot, finalNodeIds, collapsed);

  const positions = filterPositionsToIds(state.positions, finalNodeIds);
  const nextPositions = { ...positions.nodes };
  const shown = aggregates.filter((node) => finalNodeIds.has(node.id));
  for (const aggregate of shown) {
    if (nextPositions[aggregate.id] !== undefined) {
      continue;
    }
    const communityId = aggregate.metadata.communityId;
    if (typeof communityId !== 'string') {
      continue;
    }
    const members =
      snapshot.communities.find((community) => community.id === communityId)
        ?.memberNodeIds ?? [];
    const centroid = centroidOf(members, state.positions);
    if (centroid !== undefined) {
      nextPositions[aggregate.id] = centroid;
    }
  }

  return {
    snapshot: {
      metadata: snapshot.metadata,
      nodes: sortById(nodes),
      edges: sortById(finalEdges),
      communities,
    },
    positions: { nodes: nextPositions },
    aggregatedNodeIds: sortById(shown).map((node) => node.id),
  };
}
