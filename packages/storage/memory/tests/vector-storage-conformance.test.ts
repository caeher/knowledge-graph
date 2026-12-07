import { defineVectorStorageConformanceSuite } from '@knowledge-graph/testing';

import { createInMemoryVectorStorage } from '../src/index.js';

defineVectorStorageConformanceSuite({
  suiteName: 'in-memory vector storage',
  factory: {
    create: () => createInMemoryVectorStorage(),
  },
});
