import {
  compareIds,
  matchesGraphStorageFilter,
  type GraphStorageListNodesQuery,
  type GraphStorageNeighborsQuery,
  type GraphStorageNeighborsResult,
  type GraphStoragePage,
} from '@caeher/knowledge-graph-contracts';
import type {
  GraphNode,
  GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';

import type { GraphQuerySource } from './graph-query-source.js';
import {
  buildSnapshotIndex,
  collectSnapshotNeighborEdges,
  type SnapshotIndex,
} from './snapshot-index.js';

export interface SnapshotGraphQuerySourceOptions {
  readonly snapshot: GraphSnapshot;
  readonly signal?: AbortSignal | undefined;
}

function snapshotNodeMatchesQuery(
  node: GraphNode,
  query: GraphStorageListNodesQuery,
): boolean {
  if (query.types !== undefined && !query.types.includes(node.type)) {
    return false;
  }
  if (query.filter !== undefined) {
    return matchesGraphStorageFilter(query.filter, node);
  }
  return true;
}

function pageSnapshotNodes(
  items: readonly GraphNode[],
  cursor: string | undefined,
  limit: number,
): GraphStoragePage<GraphNode> {
  const sorted = [...items].sort((a, b) => compareIds(a.id, b.id));
  let start = 0;
  if (cursor !== undefined) {
    const index = sorted.findIndex((item) => item.id > cursor);
    start = index === -1 ? sorted.length : index;
  }
  const slice = sorted.slice(start, start + limit);
  const last = slice.at(-1);
  const hasMore = start + limit < sorted.length;
  if (hasMore && last !== undefined) {
    return { items: slice, nextCursor: last.id };
  }
  return { items: slice };
}

export function createSnapshotGraphQuerySource(
  options: SnapshotGraphQuerySourceOptions,
): GraphQuerySource {
  const index = buildSnapshotIndex(options.snapshot);
  const signal = options.signal ?? new AbortController().signal;
  return {
    signal,
    supportsNativeTraversal: false,
    async getNeighbors(
      query: GraphStorageNeighborsQuery,
    ): Promise<GraphStorageNeighborsResult> {
      const direction = query.direction ?? 'both';
      const edges = collectSnapshotNeighborEdges(
        index,
        query.nodeIds,
        direction,
        query.edgeTypes,
      );
      if (query.includeNodes !== true) {
        return { edges };
      }
      const nodeIds = new Set<string>();
      for (const edge of edges) {
        nodeIds.add(edge.source);
        nodeIds.add(edge.target);
      }
      const nodes: GraphNode[] = [];
      for (const id of nodeIds) {
        const node = index.nodesById.get(id);
        if (node !== undefined) {
          nodes.push(node);
        }
      }
      return { edges, nodes };
    },
    async getNode(id) {
      return index.nodesById.get(id);
    },
    async getNodes(ids) {
      return ids.map((id) => index.nodesById.get(id));
    },
    async listNodes(query: GraphStorageListNodesQuery) {
      const matching = [...index.nodesById.values()].filter((node) =>
        snapshotNodeMatchesQuery(node, query),
      );
      return pageSnapshotNodes(matching, query.cursor, query.limit);
    },
    async countNodes(query: GraphStorageListNodesQuery | undefined) {
      const resolved: GraphStorageListNodesQuery = query ?? {
        limit: Number.MAX_SAFE_INTEGER,
      };
      return [...index.nodesById.values()].filter((node) =>
        snapshotNodeMatchesQuery(node, resolved),
      ).length;
    },
    async getCommunity(id) {
      return options.snapshot.communities.find(
        (community) => community.id === id,
      );
    },
  };
}

export function getSnapshotIndex(snapshot: GraphSnapshot): SnapshotIndex {
  return buildSnapshotIndex(snapshot);
}
