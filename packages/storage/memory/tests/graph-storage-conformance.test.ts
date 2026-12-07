import { defineGraphStorageConformanceSuite } from '@knowledge-graph/testing';

import { createInMemoryGraphStorage } from '../src/index.js';

defineGraphStorageConformanceSuite({
  suiteName: 'in-memory graph storage',
  factory: {
    create: () => createInMemoryGraphStorage(),
  },
});
