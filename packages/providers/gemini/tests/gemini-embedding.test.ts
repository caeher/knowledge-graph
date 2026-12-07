import {
  createSecretRef,
  KnowledgeGraphValidationError,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import { defineEmbeddingConformanceSuite } from '@knowledge-graph/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { createGeminiEmbeddingProvider } from '../src/create-gemini-embedding-provider.js';
import {
  GEMINI_EMBEDDING_TEST_DIMENSIONS,
  observedGeminiEmbeddingKinds,
  startGeminiEmbeddingConformanceServer,
} from './gemini-embedding-conformance-server.js';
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
  executionId: 'exec-gemini-embedding',
  logger: {
    debug() {},
    info() {},
    warn() {},
    error() {},
  },
};

defineEmbeddingConformanceSuite({
  suiteName: 'Gemini EmbeddingProvider',
  factory: {
    async create() {
      conformanceServer = await startGeminiEmbeddingConformanceServer();
      return {
        provider: createGeminiEmbeddingProvider({
          apiKey: createSecretRef(
            'gemini-embedding-test',
            () => 'gemini-recorded',
          ),
          baseUrl: `${conformanceServer.origin}`,
          defaultModel: 'text-embedding-004',
          embeddingVectorSpace: {
            model: 'text-embedding-004',
            dimensions: GEMINI_EMBEDDING_TEST_DIMENSIONS,
            normalization: 'none',
          },
        }),
        observability: {
          get observedKinds(): readonly ('document' | 'query')[] {
            return observedGeminiEmbeddingKinds;
          },
          reset() {
            observedGeminiEmbeddingKinds.length = 0;
          },
        },
      };
    },
  },
});

describe('createGeminiEmbeddingProvider', () => {
  it('falla si el texto supera maxCharacters y la política es fail', async () => {
    conformanceServer = await startGeminiEmbeddingConformanceServer();
    const provider = createGeminiEmbeddingProvider({
      apiKey: createSecretRef('gemini-embedding-limit', () => 'key'),
      baseUrl: conformanceServer.origin,
      maxCharacters: 3,
      lengthPolicy: 'fail',
      embeddingVectorSpace: {
        model: 'text-embedding-004',
        dimensions: GEMINI_EMBEDDING_TEST_DIMENSIONS,
        normalization: 'none',
      },
    });
    await expect(
      provider.embed(
        { items: [{ text: 'cuatro', kind: 'document' }] },
        testContext,
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphValidationError);
  });
});
