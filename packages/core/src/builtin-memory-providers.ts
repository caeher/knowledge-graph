import {
  KnowledgeGraphUnsupportedCapabilityError,
  type CacheProvider,
  type CacheValue,
  type GraphDocumentMetadata,
  type GraphDocumentMetadataInput,
  type GraphStorageListDocumentsQuery,
  type GraphStoragePage,
  type GraphStorageProvider,
  type ProcessingContext,
  type VectorStorageProvider,
} from '@knowledge-graph/contracts';
import {
  normalizeEdgeInput,
  normalizeGraphMetadataInput,
  normalizeNodeInput,
  type EdgeInput,
  type GraphEdge,
  type GraphMetadata,
  type GraphMetadataInput,
  type GraphNode,
  type NodeInput,
} from '@knowledge-graph/graph-model';

import type { ProviderRegistry } from './provider-registry-types.js';

const BUILTIN_MEMORY_PROVIDER_NAME = 'memory';

function workspaceKey(ctx: ProcessingContext): string {
  return ctx.workspace.root;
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

function unsupported(method: string): never {
  throw new KnowledgeGraphUnsupportedCapabilityError(
    `Builtin in-memory ${method} is not available in @knowledge-graph/core defaults; supply a full storage provider.`,
  );
}

interface GraphWorkspaceState {
  metadata: GraphMetadata | null;
  nodes: Map<string, GraphNode>;
  edges: Map<string, GraphEdge>;
  documents: Map<string, GraphDocumentMetadata>;
}

function cloneDocumentMetadata(
  document: GraphDocumentMetadata,
): GraphDocumentMetadata {
  return {
    ...document,
    properties: { ...document.properties },
    metadata: { ...document.metadata },
  };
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
  if (slice.length < limit || last === undefined) {
    return { items: slice };
  }
  return { items: slice, nextCursor: last.documentId };
}

function createBuiltinGraphStorage(): GraphStorageProvider {
  const workspaces = new Map<string, GraphWorkspaceState>();

  const ensureWorkspace = (ctx: ProcessingContext): GraphWorkspaceState => {
    const key = workspaceKey(ctx);
    let state = workspaces.get(key);
    if (state === undefined) {
      state = {
        metadata: null,
        nodes: new Map(),
        edges: new Map(),
        documents: new Map(),
      };
      workspaces.set(key, state);
    }
    return state;
  };

  return {
    name: BUILTIN_MEMORY_PROVIDER_NAME,
    version: '0.0.0',
    kind: 'graph-storage',
    execution: 'local',
    capabilities: ['strong-consistency'],

    async upsertGraphMetadata(
      metadata: GraphMetadataInput,
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = ensureWorkspace(ctx);
      state.metadata = normalizeGraphMetadataInput(metadata);
    },

    async getGraphMetadata(ctx: ProcessingContext) {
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

    async getNodes(ids: readonly string[], ctx: ProcessingContext) {
      const state = ensureWorkspace(ctx);
      return ids.map((id) => {
        const node = state.nodes.get(id);
        return node === undefined ? undefined : cloneNode(node);
      });
    },

    async deleteNodes(ids: readonly string[], options, ctx: ProcessingContext) {
      const state = ensureWorkspace(ctx);
      const cascade = options?.cascade === true;
      for (const id of ids) {
        state.nodes.delete(id);
        if (cascade) {
          for (const [edgeId, edge] of state.edges) {
            if (edge.source === id || edge.target === id) {
              state.edges.delete(edgeId);
            }
          }
        }
      }
    },

    async countNodes(_query, ctx: ProcessingContext): Promise<number> {
      return ensureWorkspace(ctx).nodes.size;
    },

    async listNodes(query, ctx: ProcessingContext) {
      const state = ensureWorkspace(ctx);
      const items = [...state.nodes.values()]
        .filter(
          (node) =>
            query.types === undefined || query.types.includes(node.type),
        )
        .slice(0, query.limit)
        .map(cloneNode);
      const page: GraphStoragePage<GraphNode> = { items };
      return page;
    },

    async *iterateNodes(query, ctx: ProcessingContext) {
      const page = await this.listNodes(query, ctx);
      for (const item of page.items) {
        yield item;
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

    async getEdges(ids: readonly string[], ctx: ProcessingContext) {
      const state = ensureWorkspace(ctx);
      return ids.map((id) => state.edges.get(id));
    },

    async deleteEdges(ids: readonly string[], ctx: ProcessingContext) {
      const state = ensureWorkspace(ctx);
      for (const id of ids) {
        state.edges.delete(id);
      }
    },

    async countEdges(_query, ctx: ProcessingContext): Promise<number> {
      return ensureWorkspace(ctx).edges.size;
    },

    async listEdges(query, ctx: ProcessingContext) {
      const state = ensureWorkspace(ctx);
      const items = [...state.edges.values()]
        .filter(
          (edge) =>
            query.types === undefined || query.types.includes(edge.type),
        )
        .slice(0, query.limit);
      const page: GraphStoragePage<GraphEdge> = { items };
      return page;
    },

    async *iterateEdges(query, ctx: ProcessingContext) {
      const page = await this.listEdges(query, ctx);
      for (const item of page.items) {
        yield item;
      }
    },

    async getNeighbors() {
      unsupported('neighbor queries');
    },

    async *traverse() {
      unsupported('traversal');
      yield* [];
    },

    async upsertCommunities() {
      unsupported('communities');
    },

    async getCommunities() {
      return [];
    },

    async deleteCommunities() {
      return;
    },

    async listCommunities() {
      return { items: [] };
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
    ) {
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
    ) {
      const state = ensureWorkspace(ctx);
      const items = [...state.documents.values()].map((document) =>
        cloneDocumentMetadata(document),
      );
      return pageDocumentMetadata(items, query.cursor, query.limit);
    },

    async getMetrics(ctx: ProcessingContext) {
      const state = ensureWorkspace(ctx);
      return {
        nodeCount: state.nodes.size,
        edgeCount: state.edges.size,
        communityCount: 0,
        documentCount: state.documents.size,
        collectedAt: new Date().toISOString(),
      };
    },

    async beginTransaction() {
      unsupported('transactions');
    },

    async searchText() {
      unsupported('full-text search');
    },
  };
}

function createBuiltinVectorStorage(): VectorStorageProvider {
  const workspaces = new Map<string, Map<string, Map<string, Float32Array>>>();

  const ensureWorkspace = (ctx: ProcessingContext) => {
    const key = workspaceKey(ctx);
    let workspace = workspaces.get(key);
    if (workspace === undefined) {
      workspace = new Map();
      workspaces.set(key, workspace);
    }
    return workspace;
  };

  return {
    name: BUILTIN_MEMORY_PROVIDER_NAME,
    version: '0.0.0',
    kind: 'vector-storage',
    execution: 'local',
    capabilities: ['exact-search'],
    vectorStorageLimits: {
      supportedMetrics: ['cosine', 'dot', 'euclidean'],
      supportedFilterOperators: ['eq'],
      maxDimensions: 4096,
    },

    async ensureCollection(spec, ctx: ProcessingContext) {
      const workspace = ensureWorkspace(ctx);
      if (!workspace.has(spec.name)) {
        workspace.set(spec.name, new Map());
      }
    },

    async dropCollection(collection, ctx: ProcessingContext) {
      ensureWorkspace(ctx).delete(collection);
    },

    async upsert(collection, records, ctx: ProcessingContext) {
      const store = ensureWorkspace(ctx).get(collection);
      if (store === undefined) {
        throw new KnowledgeGraphUnsupportedCapabilityError(
          `Vector collection "${collection}" does not exist.`,
        );
      }
      for (const record of records) {
        store.set(record.id, Float32Array.from(record.vector));
      }
    },

    async get(collection, ids, ctx: ProcessingContext) {
      const store = ensureWorkspace(ctx).get(collection);
      if (store === undefined) {
        return ids.map(() => undefined);
      }
      return ids.map((id) => {
        const vector = store.get(id);
        if (vector === undefined) {
          return undefined;
        }
        return {
          id,
          vector: [...vector],
          metadata: {},
        };
      });
    },

    async delete(collection, ids, ctx: ProcessingContext) {
      const store = ensureWorkspace(ctx).get(collection);
      if (store === undefined) {
        return;
      }
      for (const id of ids) {
        store.delete(id);
      }
    },

    async deleteByFilter() {
      unsupported('vector deleteByFilter');
    },

    async query() {
      unsupported('vector query');
    },

    async count() {
      return 0;
    },

    async list() {
      return { items: [] };
    },
  };
}

function createBuiltinCache(): CacheProvider {
  const workspaces = new Map<string, Map<string, CacheValue>>();

  const ensureWorkspace = (ctx: ProcessingContext) => {
    const key = workspaceKey(ctx);
    let workspace = workspaces.get(key);
    if (workspace === undefined) {
      workspace = new Map();
      workspaces.set(key, workspace);
    }
    return workspace;
  };

  return {
    name: BUILTIN_MEMORY_PROVIDER_NAME,
    version: '0.0.0',
    kind: 'cache',
    execution: 'local',
    capabilities: ['ttl', 'namespaces'],

    async get(key, _options, ctx: ProcessingContext) {
      return ensureWorkspace(ctx).get(key);
    },

    async set(key, value, _options, ctx: ProcessingContext) {
      ensureWorkspace(ctx).set(key, structuredClone(value));
    },

    async getMany(keys, _options, ctx: ProcessingContext) {
      const workspace = ensureWorkspace(ctx);
      return keys.map((key) => workspace.get(key));
    },

    async setMany(entries, ctx: ProcessingContext) {
      const workspace = ensureWorkspace(ctx);
      for (const entry of entries) {
        workspace.set(entry.key, structuredClone(entry.value));
      }
    },

    async delete(keys, _options, ctx: ProcessingContext) {
      const workspace = ensureWorkspace(ctx);
      for (const key of keys) {
        workspace.delete(key);
      }
    },

    async invalidateByTags() {
      return;
    },
  };
}

export function registerBuiltinMemoryProvider(
  registry: ProviderRegistry,
  kind: 'graph-storage' | 'vector-storage' | 'cache',
): void {
  const factory = () => {
    switch (kind) {
      case 'graph-storage':
        return createBuiltinGraphStorage();
      case 'vector-storage':
        return createBuiltinVectorStorage();
      case 'cache':
        return createBuiltinCache();
      default: {
        const _exhaustive: never = kind;
        return _exhaustive;
      }
    }
  };

  registry.register({
    kind,
    name: BUILTIN_MEMORY_PROVIDER_NAME,
    factory,
  });
  registry.setDefault(kind, BUILTIN_MEMORY_PROVIDER_NAME);
}
