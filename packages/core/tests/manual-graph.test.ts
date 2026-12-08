import {
  KnowledgeGraphValidationError,
  type GraphStorageProvider,
  type GraphStorageTransaction,
  type ProcessingContext,
  type VectorCollectionSpec,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { deriveEdgeId } from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it, vi } from 'vitest';

import { createKnowledgeGraph } from '../src/index.js';

const TEST_VECTOR_COLLECTION: VectorCollectionSpec = {
  name: 'nodes',
  vectorSpace: {
    model: 'test',
    dimensions: 3,
    metric: 'cosine',
    normalization: 'none',
  },
};

describe('manual graph construction', () => {
  it('adds nodes and relationships from the issue example', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();

    await graph.nodes.add({
      id: 'laravel',
      label: 'Laravel',
      type: 'technology',
    });
    await graph.nodes.add({ id: 'php', label: 'PHP', type: 'language' });
    await graph.edges.add({
      source: 'laravel',
      target: 'php',
      type: 'WRITTEN_IN',
    });

    expect(await graph.nodes.has('laravel')).toBe(true);
    expect(await graph.nodes.has('php')).toBe(true);

    const edgeId = await deriveEdgeId({
      sourceId: 'laravel',
      targetId: 'php',
      type: 'WRITTEN_IN',
    });
    const edge = await graph.edges.get(edgeId);
    expect(edge?.type).toBe('WRITTEN_IN');
    expect(edge?.provenance.some((item) => item.origin === 'manual')).toBe(
      true,
    );
  });

  it('rejects a relationship when an endpoint node is missing', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();

    await expect(
      graph.edges.add({
        source: 'missing',
        target: 'php',
        type: 'WRITTEN_IN',
      }),
    ).rejects.toThrow(KnowledgeGraphValidationError);

    await graph.nodes.add({ id: 'php', label: 'PHP', type: 'language' });

    try {
      await graph.edges.add({
        source: 'missing',
        target: 'php',
        type: 'WRITTEN_IN',
      });
    } catch (error) {
      expect(error).toBeInstanceOf(KnowledgeGraphValidationError);
      if (error instanceof KnowledgeGraphValidationError) {
        expect(error.issues.some((issue) => issue.path === 'source')).toBe(
          true,
        );
      }
    }
  });

  it('allows two relationship types between the same node pair', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();

    await graph.nodes.add({ id: 'a', label: 'A', type: 'entity' });
    await graph.nodes.add({ id: 'b', label: 'B', type: 'entity' });

    await graph.edges.add({ source: 'a', target: 'b', type: 'RELATED_TO' });
    await graph.edges.add({ source: 'a', target: 'b', type: 'DEPENDS_ON' });

    const storage = graph.requireProvider(
      'graph-storage',
    ) as GraphStorageProvider;
    const ctx = graph.createProcessingContext();
    expect(await storage.countEdges(undefined, ctx)).toBe(2);
  });

  it('emits events after success and not after rollback', async () => {
    const graph = createTransactionalGraph();
    await graph.initialize();

    const created = vi.fn();
    const removed = vi.fn();
    graph.events.on('node:created', created);
    graph.events.on('node:removed', removed);

    await expect(
      graph.transaction(async (tx) => {
        await tx.nodes.add({ id: 'tx-node', label: 'Tx', type: 'entity' });
        throw new Error('force rollback');
      }),
    ).rejects.toThrow('force rollback');

    expect(created).not.toHaveBeenCalled();
    expect(await graph.nodes.has('tx-node')).toBe(false);

    await graph.transaction(async (tx) => {
      await tx.nodes.add({ id: 'committed', label: 'Ok', type: 'entity' });
    });

    expect(created).toHaveBeenCalledTimes(1);
    expect(await graph.nodes.has('committed')).toBe(true);

    await graph.transaction(async (tx) => {
      await tx.nodes.remove('committed');
    });
    expect(removed).toHaveBeenCalledTimes(1);
  });

  it('cascades edge and vector removal when deleting a node', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();
    const vectors = graph.requireProvider(
      'vector-storage',
    ) as VectorStorageProvider;
    const ctx = graph.createProcessingContext();
    await vectors.ensureCollection(TEST_VECTOR_COLLECTION, ctx);
    await vectors.upsert(
      'nodes',
      [{ id: 'vec-node', vector: [0.1, 0.2, 0.3] }],
      ctx,
    );

    await graph.nodes.add({ id: 'vec-node', label: 'V', type: 'entity' });
    await graph.edges.add({
      source: 'vec-node',
      target: 'vec-node',
      type: 'RELATED_TO',
    });

    const storage = graph.requireProvider(
      'graph-storage',
    ) as GraphStorageProvider;
    expect(await storage.countEdges(undefined, ctx)).toBe(1);

    await graph.nodes.remove('vec-node');

    expect(await storage.countEdges(undefined, ctx)).toBe(0);
    const [vector] = await vectors.get('nodes', ['vec-node'], ctx);
    expect(vector).toBeUndefined();
  });
});

function createTransactionalGraph() {
  const workspaces = new Map<
    string,
    {
      nodes: Map<string, { id: string; label: string; type: string }>;
      edges: Map<string, { id: string; source: string; target: string }>;
    }
  >();
  const snapshots = new Map<GraphStorageTransaction, string>();

  const ensure = (root: string) => {
    let workspace = workspaces.get(root);
    if (workspace === undefined) {
      workspace = { nodes: new Map(), edges: new Map() };
      workspaces.set(root, workspace);
    }
    return workspace;
  };

  const cloneState = (state: ReturnType<typeof ensure>) =>
    JSON.stringify({
      nodes: [...state.nodes.entries()],
      edges: [...state.edges.entries()],
    });

  const storage: GraphStorageProvider = {
    name: 'tx-test',
    version: '0',
    kind: 'graph-storage',
    execution: 'local',
    capabilities: ['transactions', 'strong-consistency'],
    async upsertGraphMetadata() {},
    async getGraphMetadata() {
      return null;
    },
    async upsertNodes(nodes, ctx) {
      const store = ensure(ctx.workspace.root);
      for (const node of nodes) {
        store.nodes.set(node.id, {
          id: node.id,
          label: node.label,
          type: node.type,
        });
      }
    },
    async getNodes(ids, ctx) {
      const store = ensure(ctx.workspace.root);
      return ids.map((id) => {
        const node = store.nodes.get(id);
        return node === undefined
          ? undefined
          : {
              id: node.id,
              type: node.type,
              label: node.label,
              aliases: [],
              properties: {},
              metadata: {},
              provenance: [],
              weight: 1,
              createdAt: '1970-01-01T00:00:00.000Z',
              updatedAt: '1970-01-01T00:00:00.000Z',
            };
      });
    },
    async deleteNodes(ids, options, ctx) {
      const store = ensure(ctx.workspace.root);
      const cascade = options?.cascade === true;
      for (const id of ids) {
        store.nodes.delete(id);
        if (cascade) {
          for (const [edgeId, edge] of store.edges) {
            if (edge.source === id || edge.target === id) {
              store.edges.delete(edgeId);
            }
          }
        }
      }
    },
    async countNodes(_query, ctx) {
      return ensure(ctx.workspace.root).nodes.size;
    },
    async listNodes() {
      return { items: [] };
    },
    async *iterateNodes() {},
    async upsertEdges() {},
    async getEdges() {
      return [];
    },
    async deleteEdges() {},
    async countEdges() {
      return 0;
    },
    async listEdges() {
      return { items: [] };
    },
    async *iterateEdges() {},
    async getNeighbors() {
      return { nodes: [], edges: [] };
    },
    async *traverse() {},
    async upsertCommunities() {},
    async getCommunities() {
      return [];
    },
    async deleteCommunities() {},
    async listCommunities() {
      return { items: [] };
    },
    async upsertDocumentMetadata() {},
    async getDocumentMetadata() {
      return [];
    },
    async listDocumentMetadata() {
      return { items: [] };
    },
    async getMetrics() {
      return {
        nodeCount: 0,
        edgeCount: 0,
        communityCount: 0,
        documentCount: 0,
        collectedAt: '1970-01-01T00:00:00.000Z',
      };
    },
    async beginTransaction(_options, ctx: ProcessingContext) {
      const state = ensure(ctx.workspace.root);
      const snapshot = cloneState(state);
      const tx: GraphStorageTransaction = {
        commit: async () => {
          snapshots.delete(tx);
        },
        rollback: async () => {
          const parsed = JSON.parse(snapshot) as {
            nodes: [string, { id: string; label: string; type: string }][];
            edges: [string, { id: string; source: string; target: string }][];
          };
          state.nodes = new Map(parsed.nodes);
          state.edges = new Map(parsed.edges);
          snapshots.delete(tx);
        },
      };
      snapshots.set(tx, snapshot);
      return tx;
    },
    async searchText() {
      return { items: [] };
    },
  };

  const vectors: VectorStorageProvider = {
    name: 'noop-vectors',
    version: '0',
    kind: 'vector-storage',
    execution: 'local',
    capabilities: [],
    async ensureCollection() {},
    async dropCollection() {},
    async upsert() {},
    async get() {
      return [];
    },
    async delete() {},
    async deleteByFilter() {},
    async query() {
      return [];
    },
    async count() {
      return 0;
    },
    async list() {
      return { items: [] };
    },
  };

  return createKnowledgeGraph({
    providers: {
      storage,
      vectors,
    },
  });
}
