import type { GraphStorageNeighborDirection } from '@knowledge-graph/contracts';
import type {
  GraphEdge,
  GraphNode,
  GraphSnapshot,
} from '@knowledge-graph/graph-model';

import { edgeDirectionMatches } from './neighbor-utils.js';

export interface SnapshotIndex {
  readonly nodesById: ReadonlyMap<string, GraphNode>;
  readonly edgesById: ReadonlyMap<string, GraphEdge>;
  readonly outgoingEdgeIds: ReadonlyMap<string, readonly string[]>;
  readonly incomingEdgeIds: ReadonlyMap<string, readonly string[]>;
  readonly undirectedEdgeIds: ReadonlyMap<string, readonly string[]>;
}

function addEdgeId(
  map: Map<string, Set<string>>,
  nodeId: string,
  edgeId: string,
): void {
  let set = map.get(nodeId);
  if (set === undefined) {
    set = new Set();
    map.set(nodeId, set);
  }
  set.add(edgeId);
}

export function buildSnapshotIndex(snapshot: GraphSnapshot): SnapshotIndex {
  const nodesById = new Map<string, GraphNode>();
  for (const node of snapshot.nodes) {
    nodesById.set(node.id, node);
  }
  const edgesById = new Map<string, GraphEdge>();
  const outgoing = new Map<string, Set<string>>();
  const incoming = new Map<string, Set<string>>();
  const undirected = new Map<string, Set<string>>();
  for (const edge of snapshot.edges) {
    edgesById.set(edge.id, edge);
    if (edge.directed) {
      addEdgeId(outgoing, edge.source, edge.id);
      addEdgeId(incoming, edge.target, edge.id);
    } else {
      addEdgeId(undirected, edge.source, edge.id);
      addEdgeId(undirected, edge.target, edge.id);
    }
  }
  const freeze = (
    map: Map<string, Set<string>>,
  ): ReadonlyMap<string, readonly string[]> => {
    const out = new Map<string, readonly string[]>();
    for (const [key, value] of map) {
      out.set(key, [...value]);
    }
    return out;
  };
  return {
    nodesById,
    edgesById,
    outgoingEdgeIds: freeze(outgoing),
    incomingEdgeIds: freeze(incoming),
    undirectedEdgeIds: freeze(undirected),
  };
}

function edgeIdsForNode(
  index: SnapshotIndex,
  nodeId: string,
  direction: GraphStorageNeighborDirection,
): readonly string[] {
  const collected = new Set<string>();
  switch (direction) {
    case 'out': {
      for (const edgeId of index.outgoingEdgeIds.get(nodeId) ?? []) {
        collected.add(edgeId);
      }
      for (const edgeId of index.undirectedEdgeIds.get(nodeId) ?? []) {
        collected.add(edgeId);
      }
      break;
    }
    case 'in': {
      for (const edgeId of index.incomingEdgeIds.get(nodeId) ?? []) {
        collected.add(edgeId);
      }
      for (const edgeId of index.undirectedEdgeIds.get(nodeId) ?? []) {
        collected.add(edgeId);
      }
      break;
    }
    case 'both': {
      for (const edgeId of index.outgoingEdgeIds.get(nodeId) ?? []) {
        collected.add(edgeId);
      }
      for (const edgeId of index.incomingEdgeIds.get(nodeId) ?? []) {
        collected.add(edgeId);
      }
      for (const edgeId of index.undirectedEdgeIds.get(nodeId) ?? []) {
        collected.add(edgeId);
      }
      break;
    }
    default: {
      const exhaustive: never = direction;
      return exhaustive;
    }
  }
  return [...collected];
}

export function collectSnapshotNeighborEdges(
  index: SnapshotIndex,
  nodeIds: readonly string[],
  direction: GraphStorageNeighborDirection,
  edgeTypes: readonly string[] | undefined,
): GraphEdge[] {
  const edgeIds = new Set<string>();
  for (const nodeId of nodeIds) {
    for (const edgeId of edgeIdsForNode(index, nodeId, direction)) {
      edgeIds.add(edgeId);
    }
  }
  const edges: GraphEdge[] = [];
  for (const edgeId of edgeIds) {
    const edge = index.edgesById.get(edgeId);
    if (edge === undefined) {
      continue;
    }
    if (edgeTypes !== undefined && !edgeTypes.includes(edge.type)) {
      continue;
    }
    if (
      !nodeIds.some((nodeId) => edgeDirectionMatches(edge, nodeId, direction))
    ) {
      continue;
    }
    edges.push(edge);
  }
  return edges;
}
