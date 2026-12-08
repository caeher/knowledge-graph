import { createInMemoryVectorStorage } from '@caeher/knowledge-graph-storage-memory';
import { createMockEmbeddingProvider } from '@caeher/knowledge-graph-testing';
import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import {
  createEntityResolutionProvider,
  createSemanticEntityResolutionProvider,
} from '../src/index.js';

testProvider('entity-resolution', () => createEntityResolutionProvider());
testProvider(
  'entity-resolution',
  () =>
    createSemanticEntityResolutionProvider({
      embedding: createMockEmbeddingProvider(),
      vectorStorage: createInMemoryVectorStorage(),
    }),
  { name: 'entity-resolution semántica' },
);
