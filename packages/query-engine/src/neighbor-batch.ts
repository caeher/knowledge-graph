import { compareIds } from '@caeher/knowledge-graph-contracts';
import type { GraphEdge } from '@caeher/knowledge-graph-graph-model';

import { assertNotCancelled } from './assert-not-cancelled.js';
import type { GraphQuerySource } from './graph-query-source.js';
import { edgeDirectionMatches, oppositeNodeId } from './neighbor-utils.js';
import type { GraphAdjacencyFilter } from './types.js';

export interface BatchNeighborsOptions extends GraphAdjacencyFilter {
  readonly nodeIds: readonly string[];
  readonly maxNeighborsPerNode?: number | undefined;
  readonly edgeFilter?: ((edge: GraphEdge) => boolean) | undefined;
}

export interface BatchNeighborsResult {
  /** Relaciones únicas, ordenadas por id. */
  readonly edges: readonly GraphEdge[];
  readonly edgesByNodeId: ReadonlyMap<string, readonly GraphEdge[]>;
  readonly nextNodeIds: readonly string[];
}

export async function fetchNeighborsBatch(
  source: GraphQuerySource,
  options: BatchNeighborsOptions,
): Promise<BatchNeighborsResult> {
  assertNotCancelled(options.signal ?? source.signal);
  const direction = options.direction ?? 'out';
  const edgesByNodeId = new Map<string, GraphEdge[]>(
    options.nodeIds.map((id) => [id, []]),
  );
  if (edgesByNodeId.size === 0) {
    return { edges: [], edgesByNodeId, nextNodeIds: [] };
  }
  const result = await source.getNeighbors({
    nodeIds: [...edgesByNodeId.keys()],
    direction,
    edgeTypes: options.edgeTypes,
    includeNodes: false,
  });
  // El orden del almacenamiento no está definido: ordenar hace reproducibles los
  // recorridos y qué vecinos se conservan al limitar.
  const candidates = [...result.edges]
    .filter((edge) => options.edgeFilter?.(edge) !== false)
    .sort((left, right) => compareIds(left.id, right.id));

  const limit = options.maxNeighborsPerNode ?? Number.MAX_SAFE_INTEGER;
  const edges: GraphEdge[] = [];
  const nextNodeIds = new Set<string>();
  for (const edge of candidates) {
    let kept = false;
    for (const nodeId of new Set([edge.source, edge.target])) {
      const incident = edgesByNodeId.get(nodeId);
      if (
        incident === undefined ||
        incident.length >= limit ||
        !edgeDirectionMatches(edge, nodeId, direction)
      ) {
        continue;
      }
      incident.push(edge);
      kept = true;
      const next = oppositeNodeId(edge, nodeId);
      if (next !== undefined) {
        nextNodeIds.add(next);
      }
    }
    if (kept) {
      edges.push(edge);
    }
  }
  return { edges, edgesByNodeId, nextNodeIds: [...nextNodeIds] };
}
