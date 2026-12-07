import {
  KnowledgeGraphValidationError,
  matchesGraphStorageFilter,
  matchesVectorStorageFilter,
  type GraphStorageFilter,
  type ProcessingContext,
  type VectorFilter,
  type VectorFilterScalar,
} from '@knowledge-graph/contracts';
import type {
  GraphEdge,
  GraphNode,
  JsonValue,
} from '@knowledge-graph/graph-model';

import type { RetrievalAccessControl } from './retrieval-types.js';

export function assertWorkspaceAccess(
  access: RetrievalAccessControl,
  ctx: ProcessingContext,
): void {
  if (access.workspace !== ctx.workspace.root) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'access.workspace',
        reason: 'Workspace filter does not match the processing context.',
      },
    ]);
  }
}

export function metadataToVectorFilter(
  metadata: Readonly<Record<string, VectorFilterScalar>>,
): VectorFilter | undefined {
  const filters: VectorFilter[] = Object.entries(metadata).map(
    ([path, value]) => ({
      op: 'eq',
      field: { path },
      value,
    }),
  );
  if (filters.length === 0) {
    return undefined;
  }
  if (filters.length === 1) {
    return filters[0];
  }
  return { op: 'and', filters };
}

export function metadataToGraphFilter(
  metadata: Readonly<Record<string, VectorFilterScalar>>,
): GraphStorageFilter | undefined {
  const filters: GraphStorageFilter[] = Object.entries(metadata).map(
    ([path, value]) => ({
      op: 'eq',
      field: { scope: 'metadata', path },
      value,
    }),
  );
  if (filters.length === 0) {
    return undefined;
  }
  if (filters.length === 1) {
    return filters[0];
  }
  return { op: 'and', filters };
}

export function nodePassesAccess(
  node: GraphNode,
  filter: GraphStorageFilter | undefined,
): boolean {
  return filter === undefined ? true : matchesGraphStorageFilter(filter, node);
}

export function edgePassesAccess(
  edge: GraphEdge,
  filter: GraphStorageFilter | undefined,
): boolean {
  return filter === undefined ? true : matchesGraphStorageFilter(filter, edge);
}

export function vectorMetadataPassesAccess(
  metadata: Readonly<Record<string, JsonValue>> | undefined,
  filter: VectorFilter | undefined,
): boolean {
  return filter === undefined
    ? true
    : matchesVectorStorageFilter(filter, metadata ?? {});
}
