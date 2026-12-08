import { createInMemoryGraphStorage } from '@caeher/knowledge-graph-storage-memory';
import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createRetrievalProvider } from '../src/index.js';

testProvider('retrieval', () => createRetrievalProvider(), {
  sources: () => ({ storage: createInMemoryGraphStorage() }),
});
