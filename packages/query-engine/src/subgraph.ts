import type { GraphEdge, GraphSnapshot } from '@knowledge-graph/graph-model';

import type { GraphQuerySource } from './graph-query-source.js';
import {
  buildSnapshotIndex,
  collectSnapshotNeighborEdges,
} from './snapshot-index.js';
import type { GraphSubgraph, SubgraphExtractionOptions } from './types.js';

function edgeIsInternal(
  edge: GraphEdge,
  nodeSet: ReadonlySet<string>,
): boolean {
  return nodeSet.has(edge.source) && nodeSet.has(edge.target);
}

export async function extractSubgraphFromSource(
  source: GraphQuerySource,
  options: SubgraphExtractionOptions,
): Promise<GraphSubgraph> {
  const nodeSet = new Set(options.nodeIds);
  const nodes = (
    await Promise.all(options.nodeIds.map((id) => source.getNode(id)))
  ).filter((node): node is NonNullable<typeof node> => node !== undefined);

  if (options.nodeIds.length === 0) {
    return { nodes: [], edges: [] };
  }

  const neighbors = await source.getNeighbors({
    nodeIds: options.nodeIds,
    direction: 'both',
    edgeTypes: options.edgeTypes,
    includeNodes: false,
  });
  const edges = neighbors.edges.filter((edge) => edgeIsInternal(edge, nodeSet));
  return { nodes, edges };
}

export function extractSubgraphFromSnapshot(
  snapshot: GraphSnapshot,
  options: SubgraphExtractionOptions,
): GraphSubgraph {
  const index = buildSnapshotIndex(snapshot);
  const nodeSet = new Set(options.nodeIds);
  const nodes = options.nodeIds
    .map((id) => index.nodesById.get(id))
    .filter((node): node is NonNullable<typeof node> => node !== undefined);
  const edges = collectSnapshotNeighborEdges(
    index,
    options.nodeIds,
    'both',
    options.edgeTypes,
  ).filter((edge) => edgeIsInternal(edge, nodeSet));
  return { nodes, edges };
}
