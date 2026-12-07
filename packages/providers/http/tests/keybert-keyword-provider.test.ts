import { afterEach } from 'vitest';

import { createKeyBERTKeywordProvider } from '../src/create-keybert-keyword-provider.js';
import { startKgeReferenceServer } from '../src/reference-server.js';
import type { KgeReferenceServer } from '../src/reference-server.js';
import { createTestContext } from './helpers.js';
import { defineKeywordConformanceSuite } from './keyword-conformance.js';

let server: KgeReferenceServer | undefined;

afterEach(async () => {
  if (server !== undefined) {
    await server.close();
    server = undefined;
  }
});

async function createInitializedProvider(origin: string) {
  const provider = createKeyBERTKeywordProvider({
    baseUrl: origin,
    allowPrivateAddresses: true,
  });
  await provider.initialize?.({
    logger: createTestContext('init').logger,
    events: { emit: () => undefined },
    providers: {
      resolve: () => {
        throw new Error('not used');
      },
    },
  });
  return provider;
}

defineKeywordConformanceSuite(
  {
    async create() {
      server = await startKgeReferenceServer();
      return createInitializedProvider(server.origin);
    },
  },
  () => createTestContext('keybert-conformance'),
);
