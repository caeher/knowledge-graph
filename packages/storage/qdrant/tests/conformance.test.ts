import { testProvider } from '@caeher/knowledge-graph-testing/vitest';
import { describe, inject } from 'vitest';

import { createQdrantStorage } from '../src/index.js';

const url = inject('qdrantUrl');

// Sin Docker ni QDRANT_URL no hay servidor real contra el que probar.
describe.skipIf(url === '')('qdrant', () => {
  for (const workspaceIsolation of ['payload', 'collection'] as const) {
    const prefix = `kgt-${crypto.randomUUID()}`;
    testProvider(
      'vector-storage',
      () => createQdrantStorage({ url, prefix, workspaceIsolation }),
      { name: `qdrant storage (${workspaceIsolation})` },
    );
  }
});
