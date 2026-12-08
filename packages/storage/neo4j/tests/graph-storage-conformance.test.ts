import { defineGraphStorageConformanceSuite } from '@knowledge-graph/testing';
import { describe, it } from 'vitest';

import { createNeo4jGraphStorage } from '../src/index.js';
import {
  disposeNeo4jStorage,
  loadNeo4jTestConfig,
  neo4jAuth,
} from './helpers.js';

const config = loadNeo4jTestConfig();

if (config.skip) {
  describe.skip('neo4j graph storage', () => {
    it('requires Neo4j in a container', () => {
      // Docker was not available for Testcontainers.
    });
  });
} else {
  const auth = neo4jAuth();
  defineGraphStorageConformanceSuite({
    suiteName: 'neo4j graph storage',
    factory: {
      create: () =>
        createNeo4jGraphStorage({
          uri: auth.uri,
          username: auth.username,
          password: auth.password,
        }),
      dispose: async (provider) => {
        await disposeNeo4jStorage(provider);
      },
    },
  });
}
