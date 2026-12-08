import { createInMemoryVectorStorage } from '@knowledge-graph/storage-memory';
import { createMockEmbeddingProvider } from '@knowledge-graph/testing';
import { testProvider } from '@knowledge-graph/testing/vitest';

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
