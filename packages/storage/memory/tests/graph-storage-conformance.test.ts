import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createInMemoryGraphStorage } from '../src/index.js';

testProvider('graph-storage', () => createInMemoryGraphStorage(), {
  name: 'in-memory graph storage',
});
