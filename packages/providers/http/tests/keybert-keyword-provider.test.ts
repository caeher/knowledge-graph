import { testProvider } from '@caeher/knowledge-graph-testing/vitest';
import { afterEach } from 'vitest';

import { createKeyBERTKeywordProvider } from '../src/create-keybert-keyword-provider.js';
import { startKgeReferenceServer } from '../src/reference-server.js';
import type { KgeReferenceServer } from '../src/reference-server.js';

let server: KgeReferenceServer | undefined;

afterEach(async () => {
  if (server !== undefined) {
    await server.close();
    server = undefined;
  }
});

testProvider('keyword', async () => {
  server = await startKgeReferenceServer();
  return createKeyBERTKeywordProvider({
    baseUrl: server.origin,
    allowPrivateAddresses: true,
  });
});
