import { testProvider } from '@caeher/knowledge-graph-testing/vitest';
import { describe, it } from 'vitest';

import { createPostgresGraphStorage } from '../src/index.js';
import { loadPostgresTestConfig, uniqueSchema } from './helpers.js';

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
  testProvider(
    'graph-storage',
    () =>
      createPostgresGraphStorage({
        poolConfig: { connectionString, max: 4 },
        schema,
      }),
    { name: 'postgres graph storage' },
  );
}
