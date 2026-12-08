import type {
  Community,
  CommunityInput,
  GraphEdge,
  GraphMetadata,
  GraphMetadataInput,
  GraphNode,
  JsonObject,
} from '@caeher/knowledge-graph-graph-model';

import type { GraphStorageFilter } from './graph-storage-filter.js';

/** Nivel de consistencia declarado por el almacenamiento. */
export type GraphStorageConsistencyLevel =
  'eventual' | 'read-your-writes' | 'strong';

export interface GraphStoragePage<T> {
  readonly items: readonly T[];
  readonly nextCursor?: string | undefined;
}

export interface GraphStorageListNodesQuery {
  readonly types?: readonly string[] | undefined;
  readonly filter?: GraphStorageFilter | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export interface GraphStorageListEdgesQuery {
  readonly types?: readonly string[] | undefined;
  readonly sourceIds?: readonly string[] | undefined;
  readonly targetIds?: readonly string[] | undefined;
  readonly filter?: GraphStorageFilter | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export interface GraphStorageListCommunitiesQuery {
  readonly filter?: GraphStorageFilter | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export interface GraphStorageListDocumentsQuery {
  readonly filter?: GraphStorageFilter | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export type GraphStorageNeighborDirection = 'out' | 'in' | 'both';

export interface GraphStorageNeighborsQuery {
  readonly nodeIds: readonly string[];
  readonly direction?: GraphStorageNeighborDirection | undefined;
  readonly edgeTypes?: readonly string[] | undefined;
  readonly includeNodes?: boolean | undefined;
}

export interface GraphStorageNeighborsResult {
  readonly edges: readonly GraphEdge[];
  readonly nodes?: readonly GraphNode[] | undefined;
}

export interface GraphStorageTraversalQuery {
  readonly startNodeIds: readonly string[];
  readonly direction?: GraphStorageNeighborDirection | undefined;
  readonly edgeTypes?: readonly string[] | undefined;
  readonly maxDepth?: number | undefined;
  readonly maxSteps?: number | undefined;
}

export type GraphStorageTraversalStep =
  | { readonly kind: 'node'; readonly node: GraphNode; readonly depth: number }
  | { readonly kind: 'edge'; readonly edge: GraphEdge; readonly depth: number };

export interface GraphStorageDeleteNodesOptions {
  /** Cuando el motor declara `cascade-delete`, elimina aristas incidentes. */
  readonly cascade?: boolean | undefined;
}

export interface GraphDocumentMetadataInput {
  readonly documentId: string;
  readonly title?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly byteLength?: number | undefined;
  readonly checksum?: string | undefined;
  readonly properties?: JsonObject | undefined;
  readonly metadata?: JsonObject | undefined;
  readonly ingestedAt?: string | undefined;
  readonly updatedAt?: string | undefined;
}

export interface GraphDocumentMetadata {
  readonly documentId: string;
  readonly title?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly byteLength?: number | undefined;
  readonly checksum?: string | undefined;
  readonly properties: JsonObject;
  readonly metadata: JsonObject;
  readonly ingestedAt: string;
  readonly updatedAt: string;
}

export interface GraphStorageMetrics {
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly communityCount: number;
  readonly documentCount: number;
  readonly collectedAt: string;
}

export interface GraphStorageBeginTransactionOptions {
  readonly consistency?: GraphStorageConsistencyLevel | undefined;
}

export interface GraphStorageTransaction {
  commit(): Promise<void>;
  rollback(): Promise<void>;
}

export interface GraphStorageTextSearchQuery {
  readonly query: string;
  readonly types?: readonly string[] | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export type GraphStorageMetadataRecord = GraphMetadata;
export type GraphStorageMetadataInput = GraphMetadataInput;
export type GraphStorageCommunityRecord = Community;
export type GraphStorageCommunityInput = CommunityInput;
