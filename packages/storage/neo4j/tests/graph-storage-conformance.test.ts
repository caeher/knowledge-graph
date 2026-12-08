import { testProvider } from '@caeher/knowledge-graph-testing/vitest';
import { describe, it } from 'vitest';

import { createNeo4jGraphStorage } from '../src/index.js';
import { loadNeo4jTestConfig, neo4jAuth } from './helpers.js';

const config = loadNeo4jTestConfig();

if (config.skip) {
  describe.skip('neo4j graph storage', () => {
    it('requires Neo4j in a container', () => {
      // Docker was not available for Testcontainers.
    });
  });
} else {
  const auth = neo4jAuth();
  testProvider(
    'graph-storage',
    () =>
      createNeo4jGraphStorage({
        uri: auth.uri,
        username: auth.username,
        password: auth.password,
      }),
    { name: 'neo4j graph storage' },
  );
}
