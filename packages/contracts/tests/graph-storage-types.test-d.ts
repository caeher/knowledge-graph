import type {
  GraphStorageCapability,
  GraphStorageProvider,
  Provider,
} from '../src/index.js';
import { expectTypeOf, test } from 'vitest';

test('GraphStorageProvider extiende Provider de graph-storage', () => {
  const provider = {
    name: 'demo',
    version: '0.0.1',
    kind: 'graph-storage',
    execution: 'local',
    capabilities: ['transactions', 'cascade-delete'],
    async upsertGraphMetadata() {},
    async getGraphMetadata() {
      return null;
    },
    async upsertNodes() {},
    async getNodes() {
      return [];
    },
    async deleteNodes() {},
    async countNodes() {
      return 0;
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
      return { edges: [] };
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
        collectedAt: '2026-01-01T00:00:00.000Z',
      };
    },
    async beginTransaction() {
      return { commit: async () => {}, rollback: async () => {} };
    },
    async searchText() {
      return { items: [] };
    },
  } satisfies GraphStorageProvider;

  expectTypeOf(provider).toMatchTypeOf<Provider<'graph-storage'>>();
  expectTypeOf<'transactions'>().toMatchTypeOf<GraphStorageCapability>();
});
