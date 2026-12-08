import { defineVectorStorageConformanceSuite } from '@knowledge-graph/testing';
import { describe } from 'vitest';

import {
  createPgVectorStorage,
  type PgVectorIndexOptions,
} from '../src/index.js';
import {
  disposeStorage,
  loadPgVectorTestConfig,
  uniqueSchema,
} from './helpers.js';

const config = loadPgVectorTestConfig();
const variants: readonly [
  string,
  PgVectorIndexOptions,
  ('vector' | 'halfvec')?,
][] = [
  ['hnsw', { type: 'hnsw' }],
  ['ivfflat', { type: 'ivfflat', lists: 1, buildAfterRows: 2 }],
  ['exacta', { type: 'none' }],
  ['halfvec', { type: 'hnsw' }, 'halfvec'],
];

// Sin Docker ni PGVECTOR_URL no hay base real contra la que probar.
describe.skipIf(config.skip)('pgvector', () => {
  for (const [name, index, columnType] of variants) {
    const schema = uniqueSchema('kgvec');
    defineVectorStorageConformanceSuite({
      suiteName: `pgvector storage (${name})`,
      factory: {
        create: () =>
          createPgVectorStorage({
            poolConfig: { connectionString: config.url, max: 4 },
            schema,
            index,
            columnType,
          }),
        dispose: disposeStorage,
      },
    });
  }
});
