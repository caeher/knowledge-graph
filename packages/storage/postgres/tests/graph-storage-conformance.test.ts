import { defineGraphStorageConformanceSuite } from '@knowledge-graph/testing';
import { describe, it } from 'vitest';

import { createPostgresGraphStorage } from '../src/index.js';
import {
  disposePostgresStorage,
  loadPostgresTestConfig,
  uniqueSchema,
} from './helpers.js';

const config = loadPostgresTestConfig();

if (config.skip || config.url === undefined) {
  describe.skip('postgres graph storage', () => {
    it('requires PostgreSQL in a container', () => {
      // Docker was not available for Testcontainers.
    });
  });
} else {
  const connectionString = config.url;
  const schema = uniqueSchema('kgconf');
  defineGraphStorageConformanceSuite({
    suiteName: 'postgres graph storage',
    factory: {
      create: () =>
        createPostgresGraphStorage({
          poolConfig: { connectionString, max: 4 },
          schema,
        }),
      dispose: async (provider) => {
        await disposePostgresStorage(provider);
      },
    },
  });
}
