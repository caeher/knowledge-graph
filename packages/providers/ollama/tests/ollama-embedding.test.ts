import {
  KnowledgeGraphValidationError,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import { testProvider } from '@caeher/knowledge-graph-testing/vitest';
import { afterEach, describe, expect, it } from 'vitest';

import { createOllamaEmbeddingProvider } from '../src/create-ollama-embedding-provider.js';
import {
  OLLAMA_EMBEDDING_DOCUMENT_PREFIX,
  OLLAMA_EMBEDDING_QUERY_PREFIX,
  OLLAMA_EMBEDDING_TEST_DIMENSIONS,
  observedOllamaEmbeddingKinds,
  startOllamaEmbeddingConformanceServer,
} from './ollama-embedding-conformance-server.js';
import type { TestHttpServer } from './test-http-server.js';

let conformanceServer: TestHttpServer | undefined;

afterEach(async () => {
  if (conformanceServer !== undefined) {
    await conformanceServer.close();
    conformanceServer = undefined;
  }
});

const testContext: ProcessingContext = {
  signal: new AbortController().signal,
  workspace: { root: 'test' },
  executionId: 'exec-ollama-embedding',
  logger: {
    debug() {},
    info() {},
    warn() {},
    error() {},
  },
};

testProvider(
  'embedding',
  async () => {
    observedOllamaEmbeddingKinds.length = 0;
    conformanceServer = await startOllamaEmbeddingConformanceServer();
    return createOllamaEmbeddingProvider({
      baseUrl: conformanceServer.origin,
      defaultModel: 'nomic-embed-text',
      documentPrefix: OLLAMA_EMBEDDING_DOCUMENT_PREFIX,
      queryPrefix: OLLAMA_EMBEDDING_QUERY_PREFIX,
      embeddingVectorSpace: {
        model: 'nomic-embed-text',
        dimensions: OLLAMA_EMBEDDING_TEST_DIMENSIONS,
        normalization: 'none',
      },
    });
  },
  {
    name: 'Ollama EmbeddingProvider',
    observedKinds: () => observedOllamaEmbeddingKinds,
  },
);

describe('createOllamaEmbeddingProvider', () => {
  it('falla si el texto supera maxCharacters y la política es fail', async () => {
    conformanceServer = await startOllamaEmbeddingConformanceServer();
    const provider = createOllamaEmbeddingProvider({
      baseUrl: conformanceServer.origin,
      verifyModelAvailability: false,
      maxCharacters: 2,
      lengthPolicy: 'fail',
      embeddingVectorSpace: {
        model: 'nomic-embed-text',
        dimensions: OLLAMA_EMBEDDING_TEST_DIMENSIONS,
        normalization: 'none',
      },
    });
    await expect(
      provider.embed(
        { items: [{ text: 'largo', kind: 'query' }] },
        testContext,
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphValidationError);
  });
});
