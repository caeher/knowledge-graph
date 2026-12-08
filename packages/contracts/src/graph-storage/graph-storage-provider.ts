import type {
  CommunityInput,
  EdgeInput,
  GraphEdge,
  GraphMetadata,
  GraphMetadataInput,
  GraphNode,
  NodeInput,
} from '@caeher/knowledge-graph-graph-model';

import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';
import type {
  GraphDocumentMetadata,
  GraphDocumentMetadataInput,
  GraphStorageBeginTransactionOptions,
  GraphStorageCommunityRecord,
  GraphStorageDeleteNodesOptions,
  GraphStorageListCommunitiesQuery,
  GraphStorageListDocumentsQuery,
  GraphStorageListEdgesQuery,
  GraphStorageListNodesQuery,
  GraphStorageMetrics,
  GraphStorageNeighborsQuery,
  GraphStorageNeighborsResult,
  GraphStoragePage,
  GraphStorageTextSearchQuery,
  GraphStorageTransaction,
  GraphStorageTraversalQuery,
  GraphStorageTraversalStep,
} from './graph-storage-types.js';

/**
 * Contrato portable de persistencia de grafo. Todas las operaciones reciben
 * {@link ProcessingContext} para aislar datos por espacio de trabajo (`workspace.root`).
 */
export interface GraphStorageProvider extends Provider<'graph-storage'> {
  upsertGraphMetadata(
    metadata: GraphMetadataInput,
    ctx: ProcessingContext,
  ): Promise<void>;
  getGraphMetadata(ctx: ProcessingContext): Promise<GraphMetadata | null>;

  upsertNodes(
    nodes: readonly NodeInput[],
    ctx: ProcessingContext,
  ): Promise<void>;
  getNodes(
    ids: readonly string[],
    ctx: ProcessingContext,
  ): Promise<readonly (GraphNode | undefined)[]>;
  deleteNodes(
    ids: readonly string[],
    options: GraphStorageDeleteNodesOptions | undefined,
    ctx: ProcessingContext,
  ): Promise<void>;
  countNodes(
    query: GraphStorageListNodesQuery | undefined,
    ctx: ProcessingContext,
  ): Promise<number>;
  listNodes(
    query: GraphStorageListNodesQuery,
    ctx: ProcessingContext,
  ): Promise<GraphStoragePage<GraphNode>>;
  iterateNodes(
    query: GraphStorageListNodesQuery,
    ctx: ProcessingContext,
  ): AsyncIterable<GraphNode>;

  upsertEdges(
    edges: readonly EdgeInput[],
    ctx: ProcessingContext,
  ): Promise<void>;
  getEdges(
    ids: readonly string[],
    ctx: ProcessingContext,
  ): Promise<readonly (GraphEdge | undefined)[]>;
  deleteEdges(ids: readonly string[], ctx: ProcessingContext): Promise<void>;
  countEdges(
    query: GraphStorageListEdgesQuery | undefined,
    ctx: ProcessingContext,
  ): Promise<number>;
  listEdges(
    query: GraphStorageListEdgesQuery,
    ctx: ProcessingContext,
  ): Promise<GraphStoragePage<GraphEdge>>;
  iterateEdges(
    query: GraphStorageListEdgesQuery,
    ctx: ProcessingContext,
  ): AsyncIterable<GraphEdge>;

  getNeighbors(
    query: GraphStorageNeighborsQuery,
    ctx: ProcessingContext,
  ): Promise<GraphStorageNeighborsResult>;

  traverse(
    query: GraphStorageTraversalQuery,
    ctx: ProcessingContext,
  ): AsyncIterable<GraphStorageTraversalStep>;

  upsertCommunities(
    communities: readonly CommunityInput[],
    ctx: ProcessingContext,
  ): Promise<void>;
  getCommunities(
    ids: readonly string[],
    ctx: ProcessingContext,
  ): Promise<readonly (GraphStorageCommunityRecord | undefined)[]>;
  deleteCommunities(
    ids: readonly string[],
    ctx: ProcessingContext,
  ): Promise<void>;
  listCommunities(
    query: GraphStorageListCommunitiesQuery,
    ctx: ProcessingContext,
  ): Promise<GraphStoragePage<GraphStorageCommunityRecord>>;

  upsertDocumentMetadata(
    records: readonly GraphDocumentMetadataInput[],
    ctx: ProcessingContext,
  ): Promise<void>;
  getDocumentMetadata(
    documentIds: readonly string[],
    ctx: ProcessingContext,
  ): Promise<readonly (GraphDocumentMetadata | undefined)[]>;
  listDocumentMetadata(
    query: GraphStorageListDocumentsQuery,
    ctx: ProcessingContext,
  ): Promise<GraphStoragePage<GraphDocumentMetadata>>;

  getMetrics(ctx: ProcessingContext): Promise<GraphStorageMetrics>;

  /**
   * Requiere capacidad `transactions`; en caso contrario debe lanzar
   * {@link KnowledgeGraphUnsupportedCapabilityError}.
   */
  beginTransaction(
    options: GraphStorageBeginTransactionOptions | undefined,
    ctx: ProcessingContext,
  ): Promise<GraphStorageTransaction>;

  /**
   * Requiere capacidad `full-text-search`.
   */
  searchText(
    query: GraphStorageTextSearchQuery,
    ctx: ProcessingContext,
  ): Promise<GraphStoragePage<GraphNode>>;
}
