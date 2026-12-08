import type { GraphStorageNeighborDirection } from '@caeher/knowledge-graph-contracts';
import type { GraphEdge } from '@caeher/knowledge-graph-graph-model';

import type { WorkspaceState } from './workspace-state.js';

function addToIndex(
  map: Map<string, Set<string>>,
  key: string,
  value: string,
): void {
  let set = map.get(key);
  if (set === undefined) {
    set = new Set();
    map.set(key, set);
  }
  set.add(value);
}

function removeFromIndex(
  map: Map<string, Set<string>>,
  key: string,
  value: string,
): void {
  const set = map.get(key);
  if (set === undefined) {
    return;
  }
  set.delete(value);
  if (set.size === 0) {
    map.delete(key);
  }
}

/** Actualiza índices de adyacencia al insertar o reemplazar una arista. */
export function attachEdgeToIndices(
  state: WorkspaceState,
  edge: GraphEdge,
): void {
  if (edge.directed) {
    addToIndex(state.outgoingEdgeIds, edge.source, edge.id);
    addToIndex(state.incomingEdgeIds, edge.target, edge.id);
    return;
  }
  addToIndex(state.undirectedEdgeIds, edge.source, edge.id);
  addToIndex(state.undirectedEdgeIds, edge.target, edge.id);
}

/** Elimina una arista de los índices de adyacencia. */
export function detachEdgeFromIndices(
  state: WorkspaceState,
  edge: GraphEdge,
): void {
  if (edge.directed) {
    removeFromIndex(state.outgoingEdgeIds, edge.source, edge.id);
    removeFromIndex(state.incomingEdgeIds, edge.target, edge.id);
    return;
  }
  removeFromIndex(state.undirectedEdgeIds, edge.source, edge.id);
  removeFromIndex(state.undirectedEdgeIds, edge.target, edge.id);
}

function edgeIdsFromSet(
  map: Map<string, Set<string>>,
  nodeId: string,
): readonly string[] {
  const set = map.get(nodeId);
  return set === undefined ? [] : [...set];
}

/**
 * Recolecta identificadores de aristas vecinas usando solo índices por nodo,
 * sin recorrer todas las aristas del grafo.
 */
export function collectNeighborEdgeIds(
  state: WorkspaceState,
  nodeId: string,
  direction: GraphStorageNeighborDirection,
): string[] {
  const collected = new Set<string>();
  switch (direction) {
    case 'out': {
      for (const edgeId of edgeIdsFromSet(state.outgoingEdgeIds, nodeId)) {
        collected.add(edgeId);
      }
      for (const edgeId of edgeIdsFromSet(state.undirectedEdgeIds, nodeId)) {
        collected.add(edgeId);
      }
      break;
    }
    case 'in': {
      for (const edgeId of edgeIdsFromSet(state.incomingEdgeIds, nodeId)) {
        collected.add(edgeId);
      }
      for (const edgeId of edgeIdsFromSet(state.undirectedEdgeIds, nodeId)) {
        collected.add(edgeId);
      }
      break;
    }
    case 'both': {
      for (const edgeId of edgeIdsFromSet(state.outgoingEdgeIds, nodeId)) {
        collected.add(edgeId);
      }
      for (const edgeId of edgeIdsFromSet(state.incomingEdgeIds, nodeId)) {
        collected.add(edgeId);
      }
      for (const edgeId of edgeIdsFromSet(state.undirectedEdgeIds, nodeId)) {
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
