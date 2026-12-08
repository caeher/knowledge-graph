import type { GraphStorageNeighborDirection } from '@caeher/knowledge-graph-contracts';
import type { GraphEdge } from '@caeher/knowledge-graph-graph-model';

export function edgeDirectionMatches(
  edge: GraphEdge,
  nodeId: string,
  direction: GraphStorageNeighborDirection,
): boolean {
  if (direction === 'both') {
    return edge.source === nodeId || edge.target === nodeId;
  }
  if (edge.directed) {
    if (direction === 'out') {
      return edge.source === nodeId;
    }
    return edge.target === nodeId;
  }
  return edge.source === nodeId || edge.target === nodeId;
}

export function oppositeNodeId(
  edge: GraphEdge,
  nodeId: string,
): string | undefined {
  if (edge.source === nodeId) {
    return edge.target;
  }
  if (edge.target === nodeId) {
    return edge.source;
  }
  return undefined;
}
