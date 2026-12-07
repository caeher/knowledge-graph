import { defineCacheConformanceSuite } from '@knowledge-graph/testing';

import { createInMemoryCache } from '../src/index.js';

defineCacheConformanceSuite({
  suiteName: 'in-memory cache',
  factory: {
    create: () => createInMemoryCache(),
  },
});
