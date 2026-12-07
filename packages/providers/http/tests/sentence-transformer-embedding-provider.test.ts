import { defineEmbeddingConformanceSuite } from '@knowledge-graph/testing';
import { afterEach } from 'vitest';

import { createSentenceTransformerEmbeddingProvider } from '../src/create-sentence-transformer-embedding-provider.js';
import { startKgeReferenceServer } from '../src/reference-server.js';
import type { KgeReferenceServer } from '../src/reference-server.js';
import { createTestContext } from './helpers.js';

const REFERENCE_DIMENSIONS = 8;
const REFERENCE_MODEL = 'sentence-transformers/reference';

let server: KgeReferenceServer | undefined;

afterEach(async () => {
  if (server !== undefined) {
    await server.close();
    server = undefined;
  }
});

defineEmbeddingConformanceSuite({
  suiteName: 'SentenceTransformer EmbeddingProvider over KGE HTTP',
  factory: {
    async create() {
      server = await startKgeReferenceServer({
        embeddingDimensions: REFERENCE_DIMENSIONS,
        embeddingModel: REFERENCE_MODEL,
      });
      const provider = createSentenceTransformerEmbeddingProvider({
        baseUrl: server.origin,
        allowPrivateAddresses: true,
        defaultModel: REFERENCE_MODEL,
        embeddingVectorSpace: {
          model: REFERENCE_MODEL,
          dimensions: REFERENCE_DIMENSIONS,
          normalization: 'none',
        },
      });
      await provider.initialize?.({
        logger: createTestContext('embed-init').logger,
        events: { emit: () => undefined },
        providers: {
          resolve: () => {
            throw new Error('not used');
          },
        },
      });
      return provider;
    },
    createProcessingContext: (workspaceRoot) => ({
      ...createTestContext('embed-conformance'),
      workspace: { root: workspaceRoot },
    }),
  },
});
