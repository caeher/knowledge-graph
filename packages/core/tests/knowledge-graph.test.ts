import {
  KnowledgeGraphConfigurationError,
  KnowledgeGraphValidationError,
  type GraphStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { describe, expect, it, vi } from 'vitest';

import { createKnowledgeGraph, type KnowledgeGraph } from '../src/index.js';

function graphStorageProvider(name: string): GraphStorageProvider {
  const workspaces = new Map<string, Map<string, { id: string }>>();
  const ensure = (root: string) => {
    let nodes = workspaces.get(root);
    if (nodes === undefined) {
      nodes = new Map();
      workspaces.set(root, nodes);
    }
    return nodes;
  };

  return {
    name,
    version: '0.0.0',
    kind: 'graph-storage',
    execution: 'local',
    capabilities: [],
    async upsertGraphMetadata() {
      return;
    },
    async getGraphMetadata() {
      return null;
    },
    async upsertNodes(nodes, ctx) {
      const store = ensure(ctx.workspace.root);
      for (const node of nodes) {
        store.set(node.id, { id: node.id });
      }
    },
    async getNodes(ids, ctx) {
      const store = ensure(ctx.workspace.root);
      return ids.map((id) => {
        const node = store.get(id);
        return node === undefined
          ? undefined
          : {
              id: node.id,
              type: 'entity',
              label: node.id,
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
    async deleteNodes() {
      return;
    },
    async countNodes(_query, ctx) {
      return ensure(ctx.workspace.root).size;
    },
    async listNodes() {
      return { items: [] };
    },
    async *iterateNodes() {},
    async upsertEdges() {
      return;
    },
    async getEdges() {
      return [];
    },
    async deleteEdges() {
      return;
    },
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
    async upsertCommunities() {
      return;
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
    async upsertDocumentMetadata() {
      return;
    },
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
    async beginTransaction() {
      throw new Error('not implemented');
    },
    async searchText() {
      return { items: [] };
    },
  };
}

describe('createKnowledgeGraph', () => {
  it('creates a functional graph with default in-memory providers', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();

    const storage = graph.requireProvider('graph-storage');
    expect(storage.name).toBe('memory');

    const report = await graph.healthCheck();
    expect(report.ok).toBe(true);
    expect(graph.nodes.graph).toBe(graph);
    expect(graph.edges.graph).toBe(graph);
  });

  it('rejects invalid configuration at construction time', () => {
    expect(() =>
      createKnowledgeGraph({ limits: { maxBatchItems: 0 } }),
    ).toThrow(KnowledgeGraphValidationError);

    expect(() =>
      createKnowledgeGraph({
        providers: {
          storage: {
            name: 'wrong-kind',
            version: '1',
            kind: 'llm',
            execution: 'remote',
            capabilities: ['batch'],
          } as unknown as GraphStorageProvider,
        },
      }),
    ).toThrow(KnowledgeGraphConfigurationError);
  });

  it('reports missing provider category when required', async () => {
    const graph = createKnowledgeGraph({
      providers: {
        storage: graphStorageProvider('only-graph'),
      },
    });
    await graph.initialize();

    expect(() => graph.requireProvider('embedding')).toThrow(
      KnowledgeGraphConfigurationError,
    );

    try {
      graph.requireProvider('embedding');
    } catch (error) {
      expect(error).toMatchObject({
        code: 'configuration',
        context: { kind: 'embedding', category: 'embedding' },
      });
    }
  });

  it('isolates workspace data on shared storage providers', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();
    const child: KnowledgeGraph = graph.workspace('tenant-a');

    const storage = graph.requireProvider(
      'graph-storage',
    ) as GraphStorageProvider;
    const parentCtx = graph.createProcessingContext();
    const childCtx = child.createProcessingContext();

    await storage.upsertNodes(
      [
        {
          id: 'only-parent',
          type: 'entity',
          label: 'Parent',
        },
      ],
      parentCtx,
    );
    await storage.upsertNodes(
      [
        {
          id: 'only-child',
          type: 'entity',
          label: 'Child',
        },
      ],
      childCtx,
    );

    const [parentHit] = await storage.getNodes(['only-parent'], childCtx);
    const [childHit] = await storage.getNodes(['only-child'], parentCtx);
    expect(parentHit).toBeUndefined();
    expect(childHit).toBeUndefined();
    expect(await storage.countNodes(undefined, parentCtx)).toBe(1);
    expect(await storage.countNodes(undefined, childCtx)).toBe(1);
  });

  it('dispose and initialize are idempotent', async () => {
    const graph = createKnowledgeGraph();
    const initSpy = vi.spyOn(graph.providers, 'initialize');
    const disposeSpy = vi.spyOn(graph.providers, 'dispose');

    await graph.initialize();
    await graph.initialize();
    expect(initSpy).toHaveBeenCalledTimes(1);

    await graph.dispose();
    await graph.dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });

  it('supports explicit async disposal', async () => {
    const graph = createKnowledgeGraph();
    await graph.initialize();
    await graph[Symbol.asyncDispose]();
    expect(graph.lifecycle).toBe('disposed');
    await graph.dispose();
  });
});
