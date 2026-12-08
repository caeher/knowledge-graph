import { createInMemoryGraphStorage } from '@knowledge-graph/storage-memory';
import { testProvider } from '@knowledge-graph/testing/vitest';

import { createRetrievalProvider } from '../src/index.js';

testProvider('retrieval', () => createRetrievalProvider(), {
  sources: () => ({ storage: createInMemoryGraphStorage() }),
});
