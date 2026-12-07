import type {
  GraphDocumentMetadata,
  GraphStorageCommunityRecord,
} from '@knowledge-graph/contracts';
import type {
  GraphEdge,
  GraphMetadata,
  GraphNode,
} from '@knowledge-graph/graph-model';

/** Copias defensivas para que mutar valores devueltos no altere el almacenamiento. */
export function cloneNode(node: GraphNode): GraphNode {
  return {
    ...node,
    aliases: [...node.aliases],
    properties: { ...node.properties },
    metadata: { ...node.metadata },
    provenance: [...node.provenance],
  };
}

export function cloneEdge(edge: GraphEdge): GraphEdge {
  return {
    ...edge,
    properties: { ...edge.properties },
    metadata: { ...edge.metadata },
    provenance: [...edge.provenance],
  };
}

export function cloneCommunity(
  community: GraphStorageCommunityRecord,
): GraphStorageCommunityRecord {
  const base = {
    id: community.id,
    memberNodeIds: [...community.memberNodeIds],
    properties: { ...community.properties },
    metadata: { ...community.metadata },
  } satisfies Omit<GraphStorageCommunityRecord, 'label'>;
  if (community.label !== undefined) {
    return { ...base, label: community.label };
  }
  return base;
}

export function cloneGraphMetadata(metadata: GraphMetadata): GraphMetadata {
  return {
    ...metadata,
    properties: { ...metadata.properties },
  };
}

export function cloneDocumentMetadata(
  document: GraphDocumentMetadata,
): GraphDocumentMetadata {
  return {
    ...document,
    properties: { ...document.properties },
    metadata: { ...document.metadata },
  };
}
