import {
  assertNotCancelled,
  assertGraphStorageFullTextCapability,
  assertGraphStorageTransactionCapability,
  throwGraphStorageUnsupportedCapability,
  type GraphDocumentMetadata,
  type GraphDocumentMetadataInput,
  type GraphStorageBeginTransactionOptions,
  type GraphStorageCommunityRecord,
  type GraphStorageDeleteNodesOptions,
  type GraphStorageListCommunitiesQuery,
  type GraphStorageListDocumentsQuery,
  type GraphStorageListEdgesQuery,
  type GraphStorageListNodesQuery,
  type GraphStorageMetrics,
  type GraphStorageNeighborsQuery,
  type GraphStorageNeighborsResult,
  type GraphStoragePage,
  type GraphStorageProvider,
  type GraphStorageTextSearchQuery,
  type GraphStorageTransaction,
  type GraphStorageTraversalQuery,
  type GraphStorageTraversalStep,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import {
  normalizeCommunityInput,
  normalizeEdgeInput,
  normalizeGraphMetadataInput,
  normalizeNodeInput,
  type CommunityInput,
  type EdgeInput,
  type GraphEdge,
  type GraphMetadata,
  type GraphMetadataInput,
  type GraphNode,
  type NodeInput,
} from '@caeher/knowledge-graph-graph-model';

import {
  cloneCommunity,
  cloneDocumentMetadata,
  cloneEdge,
  cloneGraphMetadata,
  cloneNode,
} from './entity-clone.js';
import {
  communityMatchesQuery,
  documentMatchesQuery,
  edgeMatchesQuery,
  nodeMatchesQuery,
  pageById,
  pageDocumentMetadata,
  sortIds,
} from './listing.js';
import {
  collectNeighborEdgeIds,
  edgeDirectionMatches,
} from './neighbor-index.js';
import {
  cloneWorkspace,
  createEmptyWorkspace,
  deleteEdgeFromWorkspace,
  deleteNodeFromWorkspace,
  upsertEdgeInWorkspace,
  upsertNodeInWorkspace,
  type WorkspaceState,
} from './workspace-state.js';

export interface InMemoryGraphStorageOptions {
  readonly name?: string | undefined;
  readonly capabilities?: GraphStorageProvider['capabilities'];
}

const DEFAULT_CAPABILITIES: GraphStorageProvider['capabilities'] = [
  'transactions',
  'native-traversal',
  'full-text-search',
  'strong-consistency',
  'cascade-delete',
];

function workspaceKey(ctx: ProcessingContext): string {
  return ctx.workspace.root;
}

/**
 * Implementación de referencia en memoria del contrato {@link GraphStorageProvider}.
 * Compatible con entornos Node.js y navegador (solo estructuras de datos estándar).
 */
export function createInMemoryGraphStorage(
  options: InMemoryGraphStorageOptions = {},
): GraphStorageProvider {
  const workspaces = new Map<string, WorkspaceState>();
  const transactionSnapshots = new WeakMap<
    GraphStorageTransaction,
    WorkspaceState
  >();

  const ensureWorkspace = (ctx: ProcessingContext): WorkspaceState => {
    assertNotCancelled(ctx);
    const key = workspaceKey(ctx);
    let state = workspaces.get(key);
    if (state === undefined) {
      state = createEmptyWorkspace();
      workspaces.set(key, state);
    }
    return state;
  };

  const provider: GraphStorageProvider = {
    name: options.name ?? 'in-memory-graph-storage',
    version: '0.0.0',
    kind: 'graph-storage',
    capabilities: options.capabilities ?? DEFAULT_CAPABILITIES,
    execution: 'local',

    async upsertGraphMetadata(
      metadata: GraphMetadataInput,
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = ensureWorkspace(ctx);
      state.metadata = cloneGraphMetadata(
        normalizeGraphMetadataInput(metadata),
      );
    },

    async getGraphMetadata(
      ctx: ProcessingContext,
    ): Promise<GraphMetadata | null> {
      const metadata = ensureWorkspace(ctx).metadata;
      return metadata === null ? null : cloneGraphMetadata(metadata);
    },

    async upsertNodes(
      nodes: readonly NodeInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = ensureWorkspace(ctx);
      // Validar el lote completo antes de escribir evita aplicarlo a medias.
      const normalized = nodes.map((input) =>
        cloneNode(normalizeNodeInput(input)),
      );
      for (const node of normalized) {
        upsertNodeInWorkspace(state, node);
      }
    },

    async getNodes(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (GraphNode | undefined)[]> {
      const state = ensureWorkspace(ctx);
      return ids.map((id) => {
        const node = state.nodes.get(id);
        return node === undefined ? undefined : cloneNode(node);
      });
    },

    async deleteNodes(
      ids: readonly string[],
      options: GraphStorageDeleteNodesOptions | undefined,
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = ensureWorkspace(ctx);
      const cascade =
        options?.cascade === true ||
        (options?.cascade !== false &&
          provider.capabilities.includes('cascade-delete'));
      for (const id of ids) {
        deleteNodeFromWorkspace(state, id);
        if (cascade) {
          for (const edgeId of collectNeighborEdgeIds(state, id, 'both')) {
            deleteEdgeFromWorkspace(state, edgeId);
          }
        }
      }
    },

    async countNodes(
      query: GraphStorageListNodesQuery | undefined,
      ctx: ProcessingContext,
    ): Promise<number> {
      const state = ensureWorkspace(ctx);
      const resolved = query ?? { limit: Number.MAX_SAFE_INTEGER };
      if (
        resolved.filter === undefined &&
        resolved.types !== undefined &&
        resolved.types.length > 0
      ) {
        const ids = new Set<string>();
        for (const type of resolved.types) {
          const bucket = state.nodesByType.get(type);
          if (bucket !== undefined) {
            for (const id of bucket) {
              ids.add(id);
            }
          }
        }
        return ids.size;
      }
      return [...state.nodes.values()].filter((node) =>
        nodeMatchesQuery(node, resolved),
      ).length;
    },

    async listNodes(
      query: GraphStorageListNodesQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphNode>> {
      const state = ensureWorkspace(ctx);
      const matching = [...state.nodes.values()]
        .filter((node) => nodeMatchesQuery(node, query))
        .map((node) => cloneNode(node));
      return pageById(matching, query.cursor, query.limit);
    },

    async *iterateNodes(
      query: GraphStorageListNodesQuery,
      ctx: ProcessingContext,
    ): AsyncIterable<GraphNode> {
      let cursor = query.cursor;
      for (;;) {
        const page = await provider.listNodes({ ...query, cursor }, ctx);
        for (const node of page.items) {
          yield node;
        }
        if (page.nextCursor === undefined) {
          return;
        }
        cursor = page.nextCursor;
      }
    },

    async upsertEdges(
      edges: readonly EdgeInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = ensureWorkspace(ctx);
      const normalized = edges.map((input) =>
        cloneEdge(normalizeEdgeInput(input)),
      );
      for (const edge of normalized) {
        upsertEdgeInWorkspace(state, edge);
      }
    },

    async getEdges(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (GraphEdge | undefined)[]> {
      const state = ensureWorkspace(ctx);
      return ids.map((id) => {
        const edge = state.edges.get(id);
        return edge === undefined ? undefined : cloneEdge(edge);
      });
    },

    async deleteEdges(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = ensureWorkspace(ctx);
      for (const id of ids) {
        deleteEdgeFromWorkspace(state, id);
      }
    },

    async countEdges(
      query: GraphStorageListEdgesQuery | undefined,
      ctx: ProcessingContext,
    ): Promise<number> {
      const state = ensureWorkspace(ctx);
      const resolved = query ?? { limit: Number.MAX_SAFE_INTEGER };
      return [...state.edges.values()].filter((edge) =>
        edgeMatchesQuery(edge, resolved),
      ).length;
    },

    async listEdges(
      query: GraphStorageListEdgesQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphEdge>> {
      const state = ensureWorkspace(ctx);
      const matching = [...state.edges.values()]
        .filter((edge) => edgeMatchesQuery(edge, query))
        .map((edge) => cloneEdge(edge));
      return pageById(matching, query.cursor, query.limit);
    },

    async *iterateEdges(
      query: GraphStorageListEdgesQuery,
      ctx: ProcessingContext,
    ): AsyncIterable<GraphEdge> {
      let cursor = query.cursor;
      for (;;) {
        const page = await provider.listEdges({ ...query, cursor }, ctx);
        for (const edge of page.items) {
          yield edge;
        }
        if (page.nextCursor === undefined) {
          return;
        }
        cursor = page.nextCursor;
      }
    },

    async getNeighbors(
      query: GraphStorageNeighborsQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStorageNeighborsResult> {
      const state = ensureWorkspace(ctx);
      const direction = query.direction ?? 'both';
      const edgeIds = new Set<string>();
      for (const nodeId of query.nodeIds) {
        for (const edgeId of collectNeighborEdgeIds(state, nodeId, direction)) {
          edgeIds.add(edgeId);
        }
      }
      const edges: GraphEdge[] = [];
      for (const edgeId of edgeIds) {
        const edge = state.edges.get(edgeId);
        if (edge === undefined) {
          continue;
        }
        if (
          query.edgeTypes !== undefined &&
          !query.edgeTypes.includes(edge.type)
        ) {
          continue;
        }
        edges.push(edge);
      }
      const clonedEdges = edges.map((edge) => cloneEdge(edge));
      if (query.includeNodes !== true) {
        return { edges: clonedEdges };
      }
      const nodeIds = new Set<string>();
      for (const edge of edges) {
        nodeIds.add(edge.source);
        nodeIds.add(edge.target);
      }
      return {
        edges: clonedEdges,
        nodes: sortIds(nodeIds)
          .map((id) => state.nodes.get(id))
          .filter((node): node is GraphNode => node !== undefined)
          .map((node) => cloneNode(node)),
      };
    },

    async *traverse(
      query: GraphStorageTraversalQuery,
      ctx: ProcessingContext,
    ): AsyncIterable<GraphStorageTraversalStep> {
      if (!provider.capabilities.includes('native-traversal')) {
        throwGraphStorageUnsupportedCapability(provider, 'native-traversal');
      }
      const state = ensureWorkspace(ctx);
      const direction = query.direction ?? 'out';
      const maxDepth = query.maxDepth ?? Number.MAX_SAFE_INTEGER;
      const maxSteps = query.maxSteps ?? Number.MAX_SAFE_INTEGER;
      const visitedNodes = new Set<string>();
      const visitedEdges = new Set<string>();
      const queue: Array<{ nodeId: string; depth: number }> = [];
      for (const nodeId of query.startNodeIds) {
        queue.push({ nodeId, depth: 0 });
      }
      let steps = 0;
      while (queue.length > 0 && steps < maxSteps) {
        const current = queue.shift();
        if (current === undefined) {
          break;
        }
        if (!visitedNodes.has(current.nodeId) && current.depth <= maxDepth) {
          visitedNodes.add(current.nodeId);
          const node = state.nodes.get(current.nodeId);
          if (node !== undefined) {
            yield { kind: 'node', node: cloneNode(node), depth: current.depth };
            steps += 1;
          }
        }
        if (current.depth >= maxDepth) {
          continue;
        }
        // Orden por id, como el recorrido genérico: ambos dan el mismo resultado.
        for (const edgeId of sortIds(
          collectNeighborEdgeIds(state, current.nodeId, direction),
        )) {
          if (visitedEdges.has(edgeId)) {
            continue;
          }
          const edge = state.edges.get(edgeId);
          if (edge === undefined) {
            continue;
          }
          if (!edgeDirectionMatches(edge, current.nodeId, direction)) {
            continue;
          }
          if (
            query.edgeTypes !== undefined &&
            !query.edgeTypes.includes(edge.type)
          ) {
            continue;
          }
          if (steps >= maxSteps) {
            return;
          }
          visitedEdges.add(edgeId);
          yield {
            kind: 'edge',
            edge: cloneEdge(edge),
            depth: current.depth + 1,
          };
          steps += 1;
          const nextNodeId =
            edge.source === current.nodeId ? edge.target : edge.source;
          queue.push({ nodeId: nextNodeId, depth: current.depth + 1 });
        }
      }
    },

    async upsertCommunities(
      communities: readonly CommunityInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = ensureWorkspace(ctx);
      const normalized = communities.map((input) =>
        cloneCommunity(normalizeCommunityInput(input)),
      );
      for (const community of normalized) {
        state.communities.set(community.id, community);
      }
    },

    async getCommunities(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (GraphStorageCommunityRecord | undefined)[]> {
      const state = ensureWorkspace(ctx);
      return ids.map((id) => {
        const community = state.communities.get(id);
        return community === undefined ? undefined : cloneCommunity(community);
      });
    },

    async deleteCommunities(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = ensureWorkspace(ctx);
      for (const id of ids) {
        state.communities.delete(id);
      }
    },

    async listCommunities(
      query: GraphStorageListCommunitiesQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphStorageCommunityRecord>> {
      const state = ensureWorkspace(ctx);
      const matching = [...state.communities.values()]
        .filter((community) => communityMatchesQuery(community, query))
        .map((community) => cloneCommunity(community));
      return pageById(matching, query.cursor, query.limit);
    },

    async upsertDocumentMetadata(
      records: readonly GraphDocumentMetadataInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = ensureWorkspace(ctx);
      const now = new Date().toISOString();
      for (const record of records) {
        const previous = state.documents.get(record.documentId);
        // Reingerir un documento conserva la fecha de su primera ingesta.
        const ingestedAt = record.ingestedAt ?? previous?.ingestedAt ?? now;
        const updatedAt =
          record.updatedAt ?? (previous === undefined ? ingestedAt : now);
        const base = {
          documentId: record.documentId,
          properties: { ...(record.properties ?? {}) },
          metadata: { ...(record.metadata ?? {}) },
          ingestedAt,
          updatedAt,
        } satisfies Omit<
          GraphDocumentMetadata,
          'title' | 'mimeType' | 'byteLength' | 'checksum'
        >;
        let document: GraphDocumentMetadata = base;
        if (record.title !== undefined) {
          document = { ...document, title: record.title };
        }
        if (record.mimeType !== undefined) {
          document = { ...document, mimeType: record.mimeType };
        }
        if (record.byteLength !== undefined) {
          document = { ...document, byteLength: record.byteLength };
        }
        if (record.checksum !== undefined) {
          document = { ...document, checksum: record.checksum };
        }
        state.documents.set(record.documentId, cloneDocumentMetadata(document));
      }
    },

    async getDocumentMetadata(
      documentIds: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (GraphDocumentMetadata | undefined)[]> {
      const state = ensureWorkspace(ctx);
      return documentIds.map((id) => {
        const document = state.documents.get(id);
        return document === undefined
          ? undefined
          : cloneDocumentMetadata(document);
      });
    },

    async listDocumentMetadata(
      query: GraphStorageListDocumentsQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphDocumentMetadata>> {
      const state = ensureWorkspace(ctx);
      const matching = [...state.documents.values()]
        .filter((document) => documentMatchesQuery(document, query))
        .map((document) => cloneDocumentMetadata(document));
      return pageDocumentMetadata(matching, query.cursor, query.limit);
    },

    async getMetrics(ctx: ProcessingContext): Promise<GraphStorageMetrics> {
      const state = ensureWorkspace(ctx);
      return {
        nodeCount: state.nodes.size,
        edgeCount: state.edges.size,
        communityCount: state.communities.size,
        documentCount: state.documents.size,
        collectedAt: new Date().toISOString(),
      };
    },

    async beginTransaction(
      _options: GraphStorageBeginTransactionOptions | undefined,
      ctx: ProcessingContext,
    ): Promise<GraphStorageTransaction> {
      assertGraphStorageTransactionCapability(provider);
      const key = workspaceKey(ctx);
      const snapshot = cloneWorkspace(ensureWorkspace(ctx));
      const tx: GraphStorageTransaction = {
        commit: async () => {
          transactionSnapshots.delete(tx);
        },
        rollback: async () => {
          workspaces.set(key, snapshot);
          transactionSnapshots.delete(tx);
        },
      };
      transactionSnapshots.set(tx, snapshot);
      return tx;
    },

    async searchText(
      query: GraphStorageTextSearchQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphNode>> {
      assertGraphStorageFullTextCapability(provider);
      const state = ensureWorkspace(ctx);
      const normalized = query.query.toLocaleLowerCase();
      const matching = [...state.nodes.values()].filter((node) => {
        if (query.types !== undefined && !query.types.includes(node.type)) {
          return false;
        }
        const haystack =
          `${node.label} ${node.content ?? ''}`.toLocaleLowerCase();
        return haystack.includes(normalized);
      });
      return pageById(
        matching.map((node) => cloneNode(node)),
        query.cursor,
        query.limit,
      );
    },
  };

  return provider;
}
