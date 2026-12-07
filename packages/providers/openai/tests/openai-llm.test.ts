import {
  createRateLimitProviderError,
  createSecretRef,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphProviderError,
  serializeForLog,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import { defineLlmConformanceSuite } from '@knowledge-graph/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { createOpenAiCompatibleLlmProvider } from '../src/create-openai-llm-provider.js';
import {
  observedOpenAiModels,
  startOpenAiConformanceServer,
} from './openai-conformance-server.js';
import type { TestHttpServer } from './test-http-server.js';
import { startTestHttpServer } from './test-http-server.js';

const servers: TestHttpServer[] = [];
let conformanceServer: TestHttpServer | undefined;

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop();
    if (server !== undefined) {
      await server.close();
    }
  }
  if (conformanceServer !== undefined) {
    await conformanceServer.close();
    conformanceServer = undefined;
  }
});

const testContext: ProcessingContext = {
  signal: new AbortController().signal,
  workspace: { root: 'test' },
  executionId: 'exec-openai-test',
  logger: {
    debug() {},
    info() {},
    warn() {},
    error() {},
  },
};

defineLlmConformanceSuite({
  suiteName: 'OpenAI-compatible LlmProvider',
  factory: {
    async create() {
      conformanceServer = await startOpenAiConformanceServer();
      const apiKey = createSecretRef('openai-test', () => 'sk-recorded-only');
      return {
        provider: createOpenAiCompatibleLlmProvider({
          apiKey,
          baseUrl: `${conformanceServer.origin}/v1`,
          defaultModel: 'default-model',
        }),
        observability: {
          get observedModels(): readonly string[] {
            return observedOpenAiModels;
          },
          reset() {
            observedOpenAiModels.length = 0;
          },
        },
      };
    },
  },
});

describe('createOpenAiCompatibleLlmProvider', () => {
  it('no expone la API key en serialización de logs', async () => {
    const server = await startOpenAiConformanceServer();
    servers.push(server);
    const apiKey = createSecretRef('openai-redaction', () => 'sk-live-secret');
    const provider = createOpenAiCompatibleLlmProvider({
      apiKey,
      baseUrl: `${server.origin}/v1`,
      defaultModel: 'gpt-test',
    });
    await provider.generate(
      { messages: [{ role: 'user', content: 'hi' }] },
      testContext,
    );
    const serialized = serializeForLog({ apiKey });
    expect(serialized).not.toContain('sk-live-secret');
  });

  it('traduce HTTP 429 a error de provider reintetable', async () => {
    const server = await startTestHttpServer((_request, response) => {
      response.writeHead(429, { 'Retry-After': '2' });
      response.end('rate limited');
    });
    servers.push(server);
    const provider = createOpenAiCompatibleLlmProvider({
      apiKey: createSecretRef('openai-429', () => 'sk-test'),
      baseUrl: `${server.origin}/v1`,
      defaultModel: 'gpt-test',
    });
    await expect(
      provider.generate(
        { messages: [{ role: 'user', content: 'hi' }] },
        testContext,
      ),
    ).rejects.toEqual(
      expect.objectContaining({
        retryable: true,
        context: expect.objectContaining({ httpStatus: 429 }),
      }),
    );
    expect(createRateLimitProviderError('x', 1).retryable).toBe(true);
  });

  it('falla si no hay modelo configurado', async () => {
    const server = await startOpenAiConformanceServer();
    servers.push(server);
    const provider = createOpenAiCompatibleLlmProvider({
      apiKey: createSecretRef('openai-model', () => 'sk-test'),
      baseUrl: `${server.origin}/v1`,
    });
    await expect(
      provider.generate(
        { messages: [{ role: 'user', content: 'hi' }] },
        testContext,
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphConfigurationError);
  });

  it('traduce errores 5xx como reintetables', async () => {
    const server = await startTestHttpServer((_request, response) => {
      response.writeHead(503);
      response.end('down');
    });
    servers.push(server);
    const provider = createOpenAiCompatibleLlmProvider({
      apiKey: createSecretRef('openai-503', () => 'sk-test'),
      baseUrl: `${server.origin}/v1`,
      defaultModel: 'gpt-test',
    });
    await expect(
      provider.generate(
        { messages: [{ role: 'user', content: 'hi' }] },
        testContext,
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphProviderError);
  });
});

const live =
  process.env['KG_OPENAI_LLM_LIVE'] === '1' &&
  process.env['OPENAI_API_KEY'] !== undefined &&
  process.env['OPENAI_API_KEY']!.length > 0;

describe.skipIf(!live)('OpenAI live (KG_OPENAI_LLM_LIVE=1)', () => {
  it('realiza una generación breve contra la API configurada', async () => {
    const provider = createOpenAiCompatibleLlmProvider({
      apiKey: createSecretRef(
        'openai-live',
        () => process.env['OPENAI_API_KEY'] ?? '',
      ),
      defaultModel: process.env['OPENAI_MODEL'] ?? 'gpt-4o-mini',
    });
    const result = await provider.generate(
      { messages: [{ role: 'user', content: 'Reply with exactly: pong' }] },
      testContext,
      { maxOutputTokens: 16 },
    );
    expect(result.text.toLowerCase()).toContain('pong');
  });
});
