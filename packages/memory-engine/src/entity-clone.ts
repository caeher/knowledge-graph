import type {
  GraphDocumentMetadata,
  GraphStorageCommunityRecord,
} from '@caeher/knowledge-graph-contracts';
import type {
  GraphEdge,
  GraphMetadata,
  GraphNode,
} from '@caeher/knowledge-graph-graph-model';

/**
 * Copias defensivas profundas: los valores son JSON y `properties` puede anidar
 * objetos, por lo que una copia superficial dejaría referencias compartidas.
 */
export function cloneNode(node: GraphNode): GraphNode {
  return structuredClone(node);
}

export function cloneEdge(edge: GraphEdge): GraphEdge {
  return structuredClone(edge);
}

export function cloneCommunity(
  community: GraphStorageCommunityRecord,
): GraphStorageCommunityRecord {
  return structuredClone(community);
}

export function cloneGraphMetadata(metadata: GraphMetadata): GraphMetadata {
  return structuredClone(metadata);
}

export function cloneDocumentMetadata(
  document: GraphDocumentMetadata,
): GraphDocumentMetadata {
  return structuredClone(document);
}
