import type {
  GraphStorageNeighborsQuery,
  GraphStorageNeighborsResult,
} from '@knowledge-graph/contracts';
import type { GraphNode, GraphSnapshot } from '@knowledge-graph/graph-model';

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
  };
}

export function getSnapshotIndex(snapshot: GraphSnapshot): SnapshotIndex {
  return buildSnapshotIndex(snapshot);
}
