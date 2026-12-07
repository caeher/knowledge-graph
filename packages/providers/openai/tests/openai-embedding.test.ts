import {
  createSecretRef,
  KnowledgeGraphValidationError,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import { defineEmbeddingConformanceSuite } from '@knowledge-graph/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { createOpenAiCompatibleEmbeddingProvider } from '../src/create-openai-embedding-provider.js';
import {
  OPENAI_EMBEDDING_DOCUMENT_PREFIX,
  OPENAI_EMBEDDING_QUERY_PREFIX,
  OPENAI_EMBEDDING_TEST_DIMENSIONS,
  observedOpenAiEmbeddingKinds,
  observedOpenAiEmbeddingModels,
  startOpenAiEmbeddingConformanceServer,
} from './openai-embedding-conformance-server.js';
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
  executionId: 'exec-openai-embedding',
  logger: {
    debug() {},
    info() {},
    warn() {},
    error() {},
  },
};

function createTestEmbeddingProvider(origin: string) {
  return createOpenAiCompatibleEmbeddingProvider({
    apiKey: createSecretRef('openai-embedding-test', () => 'sk-recorded-only'),
    baseUrl: `${origin}/v1`,
    defaultModel: 'text-embedding-test',
    documentPrefix: OPENAI_EMBEDDING_DOCUMENT_PREFIX,
    queryPrefix: OPENAI_EMBEDDING_QUERY_PREFIX,
    embeddingVectorSpace: {
      model: 'text-embedding-test',
      dimensions: OPENAI_EMBEDDING_TEST_DIMENSIONS,
      normalization: 'none',
    },
  });
}

defineEmbeddingConformanceSuite({
  suiteName: 'OpenAI-compatible EmbeddingProvider',
  factory: {
    async create() {
      conformanceServer = await startOpenAiEmbeddingConformanceServer();
      return {
        provider: createTestEmbeddingProvider(conformanceServer.origin),
        observability: {
          get observedKinds(): readonly ('document' | 'query')[] {
            return observedOpenAiEmbeddingKinds;
          },
          reset() {
            observedOpenAiEmbeddingKinds.length = 0;
            observedOpenAiEmbeddingModels.length = 0;
          },
        },
      };
    },
  },
});

describe('createOpenAiCompatibleEmbeddingProvider', () => {
  it('falla si el texto supera maxCharacters y la política es fail', async () => {
    conformanceServer = await startOpenAiEmbeddingConformanceServer();
    const provider = createOpenAiCompatibleEmbeddingProvider({
      apiKey: createSecretRef('openai-embedding-limit', () => 'sk-test'),
      baseUrl: `${conformanceServer.origin}/v1`,
      maxCharacters: 4,
      lengthPolicy: 'fail',
      embeddingVectorSpace: {
        model: 'text-embedding-test',
        dimensions: OPENAI_EMBEDDING_TEST_DIMENSIONS,
        normalization: 'none',
      },
    });
    await expect(
      provider.embed(
        { items: [{ text: 'demasiado largo', kind: 'document' }] },
        testContext,
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphValidationError);
  });

  it('trunca el texto cuando lengthPolicy es truncate', async () => {
    conformanceServer = await startOpenAiEmbeddingConformanceServer();
    const provider = createOpenAiCompatibleEmbeddingProvider({
      apiKey: createSecretRef('openai-embedding-truncate', () => 'sk-test'),
      baseUrl: `${conformanceServer.origin}/v1`,
      maxCharacters: 3,
      lengthPolicy: 'truncate',
      embeddingVectorSpace: {
        model: 'text-embedding-test',
        dimensions: OPENAI_EMBEDDING_TEST_DIMENSIONS,
        normalization: 'none',
      },
    });
    const result = await provider.embed(
      { items: [{ text: 'abcdef', kind: 'document' }] },
      testContext,
    );
    expect(result.vectors).toHaveLength(1);
    const requestBody = conformanceServer.requests[0]?.body ?? '';
    expect(requestBody).toContain('"abc"');
    expect(requestBody).not.toContain('abcdef');
  });
});
