import { defineVectorStorageConformanceSuite } from '@knowledge-graph/testing';
import { describe, inject } from 'vitest';

import { createQdrantStorage } from '../src/index.js';

const url = inject('qdrantUrl');

// Sin Docker ni QDRANT_URL no hay servidor real contra el que probar.
describe.skipIf(url === '')('qdrant', () => {
  for (const workspaceIsolation of ['payload', 'collection'] as const) {
    const prefix = `kgt-${crypto.randomUUID()}`;
    defineVectorStorageConformanceSuite({
      suiteName: `qdrant storage (${workspaceIsolation})`,
      factory: {
        create: () => createQdrantStorage({ url, prefix, workspaceIsolation }),
      },
    });
  }
});
