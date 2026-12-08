import { testProvider } from '@caeher/knowledge-graph-testing/vitest';
import { afterEach } from 'vitest';

import { createSentenceTransformerEmbeddingProvider } from '../src/create-sentence-transformer-embedding-provider.js';
import { startKgeReferenceServer } from '../src/reference-server.js';
import type { KgeReferenceServer } from '../src/reference-server.js';

const REFERENCE_DIMENSIONS = 8;
const REFERENCE_MODEL = 'sentence-transformers/reference';

let server: KgeReferenceServer | undefined;

afterEach(async () => {
  if (server !== undefined) {
    await server.close();
    server = undefined;
  }
});

testProvider(
  'embedding',
  async () => {
    server = await startKgeReferenceServer({
      embeddingDimensions: REFERENCE_DIMENSIONS,
      embeddingModel: REFERENCE_MODEL,
    });
    return createSentenceTransformerEmbeddingProvider({
      baseUrl: server.origin,
      allowPrivateAddresses: true,
      defaultModel: REFERENCE_MODEL,
      embeddingVectorSpace: {
        model: REFERENCE_MODEL,
        dimensions: REFERENCE_DIMENSIONS,
        normalization: 'none',
      },
    });
  },
  { name: 'SentenceTransformer EmbeddingProvider over KGE HTTP' },
);
