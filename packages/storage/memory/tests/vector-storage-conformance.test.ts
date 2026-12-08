import { testProvider } from '@knowledge-graph/testing/vitest';

import { createInMemoryVectorStorage } from '../src/index.js';

testProvider('vector-storage', () => createInMemoryVectorStorage(), {
  name: 'in-memory vector storage',
});
