import { matchesGraphStorageFilter } from '@caeher/knowledge-graph-contracts';
import type {
  GraphDocumentMetadata,
  GraphStorageListCommunitiesQuery,
  GraphStorageListDocumentsQuery,
  GraphStorageListEdgesQuery,
  GraphStorageListNodesQuery,
  GraphStoragePage,
} from '@caeher/knowledge-graph-contracts';
import type {
  GraphEdge,
  GraphNode,
  JsonObject,
} from '@caeher/knowledge-graph-graph-model';

import { compareIds } from '@caeher/knowledge-graph-contracts';

export function pageById<T extends { readonly id: string }>(
  items: readonly T[],
  cursor: string | undefined,
  limit: number,
): GraphStoragePage<T> {
  const sorted = [...items].sort((a, b) => compareIds(a.id, b.id));
  let start = 0;
  if (cursor !== undefined) {
    const index = sorted.findIndex((item) => item.id > cursor);
    start = index === -1 ? sorted.length : index;
  }
  const slice = sorted.slice(start, start + limit);
  const last = slice.at(-1);
  const hasMore = start + limit < sorted.length;
  if (hasMore && last !== undefined) {
    return { items: slice, nextCursor: last.id };
  }
  return { items: slice };
}

export function pageDocumentMetadata(
  items: readonly GraphDocumentMetadata[],
  cursor: string | undefined,
  limit: number,
): GraphStoragePage<GraphDocumentMetadata> {
  const sorted = [...items].sort((a, b) =>
    compareIds(a.documentId, b.documentId),
  );
  let start = 0;
  if (cursor !== undefined) {
    const index = sorted.findIndex((item) => item.documentId > cursor);
    start = index === -1 ? sorted.length : index;
  }
  const slice = sorted.slice(start, start + limit);
  const last = slice.at(-1);
  const hasMore = start + limit < sorted.length;
  if (hasMore && last !== undefined) {
    return { items: slice, nextCursor: last.documentId };
  }
  return { items: slice };
}

export function nodeMatchesQuery(
  node: GraphNode,
  query: GraphStorageListNodesQuery,
): boolean {
  if (query.types !== undefined && !query.types.includes(node.type)) {
    return false;
  }
  if (query.filter !== undefined) {
    return matchesGraphStorageFilter(query.filter, node);
  }
  return true;
}

export function edgeMatchesQuery(
  edge: GraphEdge,
  query: GraphStorageListEdgesQuery,
): boolean {
  if (query.types !== undefined && !query.types.includes(edge.type)) {
    return false;
  }
  if (query.sourceIds !== undefined && !query.sourceIds.includes(edge.source)) {
    return false;
  }
  if (query.targetIds !== undefined && !query.targetIds.includes(edge.target)) {
    return false;
  }
  if (query.filter !== undefined) {
    return matchesGraphStorageFilter(query.filter, edge);
  }
  return true;
}

export function communityMatchesQuery(
  community: { properties: JsonObject; metadata: JsonObject },
  query: GraphStorageListCommunitiesQuery,
): boolean {
  if (query.filter === undefined) {
    return true;
  }
  return matchesGraphStorageFilter(query.filter, community);
}

export function documentMatchesQuery(
  document: GraphDocumentMetadata,
  query: GraphStorageListDocumentsQuery,
): boolean {
  if (query.filter === undefined) {
    return true;
  }
  return matchesGraphStorageFilter(query.filter, {
    properties: document.properties,
    metadata: document.metadata,
  });
}

export function sortIds(ids: Iterable<string>): string[] {
  return [...ids].sort(compareIds);
}
