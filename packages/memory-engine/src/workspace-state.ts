import type {
  GraphDocumentMetadata,
  GraphStorageCommunityRecord,
} from '@caeher/knowledge-graph-contracts';
import type {
  GraphEdge,
  GraphMetadata,
  GraphNode,
} from '@caeher/knowledge-graph-graph-model';

import {
  cloneCommunity,
  cloneDocumentMetadata,
  cloneEdge,
  cloneGraphMetadata,
  cloneNode,
} from './entity-clone.js';
import {
  attachEdgeToIndices,
  detachEdgeFromIndices,
} from './neighbor-index.js';

export interface WorkspaceState {
  metadata: GraphMetadata | null;
  nodes: Map<string, GraphNode>;
  edges: Map<string, GraphEdge>;
  communities: Map<string, GraphStorageCommunityRecord>;
  documents: Map<string, GraphDocumentMetadata>;
  /** Índice por tipo de nodo (solo identificadores). */
  nodesByType: Map<string, Set<string>>;
  /** Aristas dirigidas salientes por nodo origen. */
  outgoingEdgeIds: Map<string, Set<string>>;
  /** Aristas dirigidas entrantes por nodo destino. */
  incomingEdgeIds: Map<string, Set<string>>;
  /** Aristas no dirigidas incidentes por extremo. */
  undirectedEdgeIds: Map<string, Set<string>>;
}

export function createEmptyWorkspace(): WorkspaceState {
  return {
    metadata: null,
    nodes: new Map(),
    edges: new Map(),
    communities: new Map(),
    documents: new Map(),
    nodesByType: new Map(),
    outgoingEdgeIds: new Map(),
    incomingEdgeIds: new Map(),
    undirectedEdgeIds: new Map(),
  };
}

function addNodeTypeIndex(state: WorkspaceState, node: GraphNode): void {
  let set = state.nodesByType.get(node.type);
  if (set === undefined) {
    set = new Set();
    state.nodesByType.set(node.type, set);
  }
  set.add(node.id);
}

function removeNodeTypeIndex(state: WorkspaceState, node: GraphNode): void {
  const set = state.nodesByType.get(node.type);
  if (set === undefined) {
    return;
  }
  set.delete(node.id);
  if (set.size === 0) {
    state.nodesByType.delete(node.type);
  }
}

export function upsertNodeInWorkspace(
  state: WorkspaceState,
  node: GraphNode,
): void {
  const previous = state.nodes.get(node.id);
  if (previous !== undefined && previous.type !== node.type) {
    removeNodeTypeIndex(state, previous);
  }
  state.nodes.set(node.id, node);
  addNodeTypeIndex(state, node);
}

export function deleteNodeFromWorkspace(
  state: WorkspaceState,
  id: string,
): void {
  const previous = state.nodes.get(id);
  if (previous !== undefined) {
    removeNodeTypeIndex(state, previous);
  }
  state.nodes.delete(id);
}

export function upsertEdgeInWorkspace(
  state: WorkspaceState,
  edge: GraphEdge,
): void {
  const previous = state.edges.get(edge.id);
  if (previous !== undefined) {
    detachEdgeFromIndices(state, previous);
  }
  state.edges.set(edge.id, edge);
  attachEdgeToIndices(state, edge);
}

export function deleteEdgeFromWorkspace(
  state: WorkspaceState,
  edgeId: string,
): void {
  const edge = state.edges.get(edgeId);
  if (edge === undefined) {
    return;
  }
  detachEdgeFromIndices(state, edge);
  state.edges.delete(edgeId);
}

export function cloneWorkspace(state: WorkspaceState): WorkspaceState {
  const cloned = createEmptyWorkspace();
  cloned.metadata =
    state.metadata === null ? null : cloneGraphMetadata(state.metadata);
  for (const node of state.nodes.values()) {
    upsertNodeInWorkspace(cloned, cloneNode(node));
  }
  for (const edge of state.edges.values()) {
    upsertEdgeInWorkspace(cloned, cloneEdge(edge));
  }
  for (const [id, community] of state.communities) {
    cloned.communities.set(id, cloneCommunity(community));
  }
  for (const [id, document] of state.documents) {
    cloned.documents.set(id, cloneDocumentMetadata(document));
  }
  return cloned;
}
