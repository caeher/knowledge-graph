import {
  assertGraphStorageFullTextCapability,
  assertGraphStorageTransactionCapability,
  matchesGraphStorageFilter,
  throwGraphStorageUnsupportedCapability,
  type GraphDocumentMetadata,
  type GraphDocumentMetadataInput,
  type GraphStorageBeginTransactionOptions,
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
} from '@knowledge-graph/contracts';
import {
  normalizeCommunityInput,
  normalizeEdgeInput,
  normalizeGraphMetadataInput,
  normalizeNodeInput,
  type Community,
  type CommunityInput,
  type EdgeInput,
  type GraphEdge,
  type GraphMetadata,
  type GraphMetadataInput,
  type GraphNode,
  type NodeInput,
} from '@knowledge-graph/graph-model';

interface WorkspaceState {
  metadata: GraphMetadata | null;
  nodes: Map<string, GraphNode>;
  edges: Map<string, GraphEdge>;
  communities: Map<string, Community>;
  documents: Map<string, GraphDocumentMetadata>;
}

function cloneNode(node: GraphNode): GraphNode {
  return {
    ...node,
    aliases: [...node.aliases],
    properties: { ...node.properties },
    metadata: { ...node.metadata },
    provenance: [...node.provenance],
  };
}

function cloneEdge(edge: GraphEdge): GraphEdge {
  return {
    ...edge,
    properties: { ...edge.properties },
    metadata: { ...edge.metadata },
    provenance: [...edge.provenance],
  };
}

function cloneCommunity(community: Community): Community {
  const base = {
    id: community.id,
    memberNodeIds: [...community.memberNodeIds],
    properties: { ...community.properties },
    metadata: { ...community.metadata },
  } satisfies Omit<Community, 'label'>;
  if (community.label !== undefined) {
    return { ...base, label: community.label };
  }
  return base;
}

function cloneWorkspace(state: WorkspaceState): WorkspaceState {
  return {
    metadata: state.metadata
      ? { ...state.metadata, properties: { ...state.metadata.properties } }
      : null,
    nodes: new Map(
      [...state.nodes.entries()].map(([id, node]) => [id, cloneNode(node)]),
    ),
    edges: new Map(
      [...state.edges.entries()].map(([id, edge]) => [id, cloneEdge(edge)]),
    ),
    communities: new Map(
      [...state.communities.entries()].map(([id, community]) => [
        id,
        cloneCommunity(community),
      ]),
    ),
    documents: new Map(
      [...state.documents.entries()].map(([id, document]) => [
        id,
        {
          ...document,
          properties: { ...document.properties },
          metadata: { ...document.metadata },
        },
      ]),
    ),
  };
}

function workspaceKey(ctx: ProcessingContext): string {
  return ctx.workspace.root;
}

function sortIds(ids: Iterable<string>): string[] {
  return [...ids].sort((a, b) => a.localeCompare(b));
}

function pageDocumentMetadata(
  items: readonly GraphDocumentMetadata[],
  cursor: string | undefined,
  limit: number,
): GraphStoragePage<GraphDocumentMetadata> {
  const sorted = [...items].sort((a, b) =>
    a.documentId.localeCompare(b.documentId),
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

function pageById<T extends { readonly id: string }>(
  items: readonly T[],
  cursor: string | undefined,
  limit: number,
): GraphStoragePage<T> {
  const sorted = [...items].sort((a, b) => a.id.localeCompare(b.id));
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

function nodeMatchesQuery(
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

function edgeMatchesQuery(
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

function edgeTouchesNode(edge: GraphEdge, nodeId: string): boolean {
  if (edge.directed) {
    return edge.source === nodeId || edge.target === nodeId;
  }
  return edge.source === nodeId || edge.target === nodeId;
}

function edgeDirectionMatches(
  edge: GraphEdge,
  nodeId: string,
  direction: NonNullable<GraphStorageNeighborsQuery['direction']>,
): boolean {
  if (direction === 'both') {
    return edgeTouchesNode(edge, nodeId);
  }
  if (edge.directed) {
    if (direction === 'out') {
      return edge.source === nodeId;
    }
    return edge.target === nodeId;
  }
  return edgeTouchesNode(edge, nodeId);
}

export interface MinimalGraphStorageDoubleOptions {
  readonly capabilities?: GraphStorageProvider['capabilities'];
}

const DEFAULT_CAPABILITIES: GraphStorageProvider['capabilities'] = [
  'transactions',
  'native-traversal',
  'full-text-search',
  'durable',
  'strong-consistency',
  'cascade-delete',
];

/**
 * Implementación mínima solo para validar la suite de conformidad en este paquete.
 * No usar como almacenamiento de producto (ver issue #13).
 */
export function createMinimalGraphStorageDouble(
  options: MinimalGraphStorageDoubleOptions = {},
): GraphStorageProvider {
  const workspaces = new Map<string, WorkspaceState>();
  const rollbacks = new WeakMap<GraphStorageTransaction, WorkspaceState>();

  const ensureWorkspace = (ctx: ProcessingContext): WorkspaceState => {
    const key = workspaceKey(ctx);
    let state = workspaces.get(key);
    if (state === undefined) {
      state = {
        metadata: null,
        nodes: new Map(),
        edges: new Map(),
        communities: new Map(),
        documents: new Map(),
      };
      workspaces.set(key, state);
    }
    return state;
  };

  const provider: GraphStorageProvider = {
    name: 'minimal-graph-storage-double',
    version: '0.0.0-test',
    kind: 'graph-storage',
    capabilities: options.capabilities ?? DEFAULT_CAPABILITIES,
    execution: 'local',

    async upsertGraphMetadata(
      metadata: GraphMetadataInput,
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = ensureWorkspace(ctx);
      state.metadata = normalizeGraphMetadataInput(metadata);
    },

    async getGraphMetadata(
      ctx: ProcessingContext,
    ): Promise<GraphMetadata | null> {
      return ensureWorkspace(ctx).metadata;
    },

    async upsertNodes(
      nodes: readonly NodeInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = ensureWorkspace(ctx);
      for (const input of nodes) {
        state.nodes.set(input.id, normalizeNodeInput(input));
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
        state.nodes.delete(id);
        if (cascade) {
          for (const [edgeId, edge] of state.edges) {
            if (edgeTouchesNode(edge, id)) {
              state.edges.delete(edgeId);
            }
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
      for (const input of edges) {
        state.edges.set(input.id, normalizeEdgeInput(input));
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
        state.edges.delete(id);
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
      const edges = [...state.edges.values()].filter((edge) => {
        if (
          query.edgeTypes !== undefined &&
          !query.edgeTypes.includes(edge.type)
        ) {
          return false;
        }
        return query.nodeIds.some((nodeId) =>
          edgeDirectionMatches(edge, nodeId, direction),
        );
      });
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
        for (const edge of state.edges.values()) {
          if (visitedEdges.has(edge.id)) {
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
          visitedEdges.add(edge.id);
          yield {
            kind: 'edge',
            edge: cloneEdge(edge),
            depth: current.depth + 1,
          };
          steps += 1;
          const nextNodeId =
            edge.source === current.nodeId ? edge.target : edge.source;
          queue.push({ nodeId: nextNodeId, depth: current.depth + 1 });
          if (steps >= maxSteps) {
            return;
          }
        }
      }
    },

    async upsertCommunities(
      communities: readonly CommunityInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = ensureWorkspace(ctx);
      for (const input of communities) {
        state.communities.set(input.id, normalizeCommunityInput(input));
      }
    },

    async getCommunities(
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (Community | undefined)[]> {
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
    ): Promise<GraphStoragePage<Community>> {
      const state = ensureWorkspace(ctx);
      const matching = [...state.communities.values()].filter((community) => {
        if (query.filter === undefined) {
          return true;
        }
        return matchesGraphStorageFilter(query.filter, {
          properties: community.properties,
          metadata: community.metadata,
        });
      });
      return pageById(matching, query.cursor, query.limit);
    },

    async upsertDocumentMetadata(
      records: readonly GraphDocumentMetadataInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = ensureWorkspace(ctx);
      const now = new Date().toISOString();
      for (const record of records) {
        const ingestedAt = record.ingestedAt ?? now;
        const updatedAt = record.updatedAt ?? ingestedAt;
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
        state.documents.set(record.documentId, document);
      }
    },

    async getDocumentMetadata(
      documentIds: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (GraphDocumentMetadata | undefined)[]> {
      const state = ensureWorkspace(ctx);
      return documentIds.map((id) => {
        const document = state.documents.get(id);
        if (document === undefined) {
          return undefined;
        }
        return {
          ...document,
          properties: { ...document.properties },
          metadata: { ...document.metadata },
        };
      });
    },

    async listDocumentMetadata(
      query: GraphStorageListDocumentsQuery,
      ctx: ProcessingContext,
    ): Promise<GraphStoragePage<GraphDocumentMetadata>> {
      const state = ensureWorkspace(ctx);
      const matching = [...state.documents.values()].filter((document) => {
        if (query.filter === undefined) {
          return true;
        }
        return matchesGraphStorageFilter(query.filter, {
          properties: document.properties,
          metadata: document.metadata,
        });
      });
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
          rollbacks.delete(tx);
        },
        rollback: async () => {
          workspaces.set(key, snapshot);
          rollbacks.delete(tx);
        },
      };
      rollbacks.set(tx, snapshot);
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
