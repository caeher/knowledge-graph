import type { GraphStorageNeighborDirection } from '@knowledge-graph/contracts';
import type { GraphEdge } from '@knowledge-graph/graph-model';

import { assertNotCancelled } from './assert-not-cancelled.js';
import type { GraphQuerySource } from './graph-query-source.js';
import { edgeDirectionMatches, oppositeNodeId } from './neighbor-utils.js';
import type { GraphAdjacencyFilter } from './types.js';

export interface BatchNeighborsOptions extends GraphAdjacencyFilter {
  readonly nodeIds: readonly string[];
  readonly maxNeighborsPerNode?: number | undefined;
}

export interface BatchNeighborsResult {
  readonly edges: readonly GraphEdge[];
  readonly nextNodeIds: readonly string[];
}

function filterEdgesPerNodeLimit(
  edges: readonly GraphEdge[],
  nodeIds: readonly string[],
  direction: GraphStorageNeighborDirection,
  maxNeighborsPerNode: number | undefined,
): GraphEdge[] {
  if (maxNeighborsPerNode === undefined) {
    return [...edges];
  }
  const allowed = new Map<string, number>();
  for (const nodeId of nodeIds) {
    allowed.set(nodeId, maxNeighborsPerNode);
  }
  const kept: GraphEdge[] = [];
  for (const edge of edges) {
    for (const nodeId of nodeIds) {
      if (!edgeDirectionMatches(edge, nodeId, direction)) {
        continue;
      }
      const remaining = allowed.get(nodeId);
      if (remaining === undefined || remaining <= 0) {
        continue;
      }
      allowed.set(nodeId, remaining - 1);
      kept.push(edge);
      break;
    }
  }
  return kept;
}

export async function fetchNeighborsBatch(
  source: GraphQuerySource,
  options: BatchNeighborsOptions,
): Promise<BatchNeighborsResult> {
  const signal = options.signal ?? source.signal;
  assertNotCancelled(signal);
  const direction = options.direction ?? 'out';
  if (options.nodeIds.length === 0) {
    return { edges: [], nextNodeIds: [] };
  }
  const result = await source.getNeighbors({
    nodeIds: options.nodeIds,
    direction,
    edgeTypes: options.edgeTypes,
    includeNodes: false,
  });
  const edges = filterEdgesPerNodeLimit(
    result.edges,
    options.nodeIds,
    direction,
    options.maxNeighborsPerNode,
  );
  const nextNodeIds: string[] = [];
  for (const edge of edges) {
    for (const nodeId of options.nodeIds) {
      if (!edgeDirectionMatches(edge, nodeId, direction)) {
        continue;
      }
      const next = oppositeNodeId(edge, nodeId);
      if (next !== undefined) {
        nextNodeIds.push(next);
      }
    }
  }
  return { edges, nextNodeIds };
}
