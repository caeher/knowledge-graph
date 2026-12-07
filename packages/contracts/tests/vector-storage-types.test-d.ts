import type {
  Provider,
  VectorStorageCapability,
  VectorStorageProvider,
} from '../src/index.js';
import { expectTypeOf, test } from 'vitest';

test('VectorStorageProvider extiende Provider de vector-storage', () => {
  const provider = {
    name: 'demo',
    version: '0.0.1',
    kind: 'vector-storage',
    execution: 'local',
    capabilities: ['exact-search', 'pre-filter', 'strong-consistency'],
    vectorStorageLimits: {
      supportedMetrics: ['cosine', 'dot', 'euclidean'],
      supportedFilterOperators: [
        'eq',
        'ne',
        'in',
        'gt',
        'gte',
        'lt',
        'lte',
        'exists',
      ],
    },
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
  } satisfies VectorStorageProvider;

  expectTypeOf(provider).toMatchTypeOf<Provider<'vector-storage'>>();
  expectTypeOf<'exact-search'>().toMatchTypeOf<VectorStorageCapability>();
});
