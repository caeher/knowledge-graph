import {
  createRateLimitProviderError,
  createSecretRef,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphProviderError,
  serializeForLog,
  supports,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import { defineLlmConformanceSuite } from '@knowledge-graph/testing';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createAnthropicLlmProvider,
  resolveAnthropicCapabilities,
} from '../src/index.js';
import {
  observedAnthropicModels,
  startAnthropicConformanceServer,
} from './anthropic-conformance-server.js';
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
  executionId: 'exec-anthropic-test',
  logger: {
    debug() {},
    info() {},
    warn() {},
    error() {},
  },
};

defineLlmConformanceSuite({
  suiteName: 'Anthropic LlmProvider',
  factory: {
    async create() {
      conformanceServer = await startAnthropicConformanceServer();
      const apiKey = createSecretRef(
        'anthropic-test',
        () => 'anthropic-recorded',
      );
      return {
        provider: createAnthropicLlmProvider({
          apiKey,
          baseUrl: conformanceServer.origin,
          defaultModel: 'default-model',
        }),
        observability: {
          get observedModels(): readonly string[] {
            return observedAnthropicModels;
          },
          reset() {
            observedAnthropicModels.length = 0;
          },
        },
      };
    },
  },
});

describe('createAnthropicLlmProvider', () => {
  it('no expone la API key en serialización de logs', async () => {
    const server = await startAnthropicConformanceServer();
    servers.push(server);
    const apiKey = createSecretRef(
      'anthropic-redaction',
      () => 'anthropic-live-secret',
    );
    const provider = createAnthropicLlmProvider({
      apiKey,
      baseUrl: server.origin,
      defaultModel: 'claude-test',
    });
    await provider.generate(
      { messages: [{ role: 'user', content: 'hi' }] },
      testContext,
    );
    const serialized = serializeForLog({ apiKey });
    expect(serialized).not.toContain('anthropic-live-secret');
  });

  it('traduce HTTP 429 a error de provider reintetable', async () => {
    const server = await startTestHttpServer((_request, response) => {
      response.writeHead(429, { 'Retry-After': '2' });
      response.end('rate limited');
    });
    servers.push(server);
    const provider = createAnthropicLlmProvider({
      apiKey: createSecretRef('anthropic-429', () => 'key-test'),
      baseUrl: server.origin,
      defaultModel: 'claude-test',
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

  it('traduce HTTP 529 como saturación reintetable', async () => {
    const server = await startTestHttpServer((_request, response) => {
      response.writeHead(529);
      response.end('overloaded');
    });
    servers.push(server);
    const provider = createAnthropicLlmProvider({
      apiKey: createSecretRef('anthropic-529', () => 'key-test'),
      baseUrl: server.origin,
      defaultModel: 'claude-test',
    });
    await expect(
      provider.generate(
        { messages: [{ role: 'user', content: 'hi' }] },
        testContext,
      ),
    ).rejects.toEqual(
      expect.objectContaining({
        retryable: true,
        context: expect.objectContaining({ httpStatus: 529 }),
      }),
    );
  });

  it('falla si no hay modelo configurado', async () => {
    const server = await startAnthropicConformanceServer();
    servers.push(server);
    const provider = createAnthropicLlmProvider({
      apiKey: createSecretRef('anthropic-model', () => 'key-test'),
      baseUrl: server.origin,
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
    const provider = createAnthropicLlmProvider({
      apiKey: createSecretRef('anthropic-503', () => 'key-test'),
      baseUrl: server.origin,
      defaultModel: 'claude-test',
    });
    await expect(
      provider.generate(
        { messages: [{ role: 'user', content: 'hi' }] },
        testContext,
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphProviderError);
  });

  it('declara solo batch para modelos heredados sin streaming', () => {
    const caps = resolveAnthropicCapabilities('claude-instant-1');
    expect(caps).toEqual(['batch']);
    const provider = createAnthropicLlmProvider({
      apiKey: createSecretRef('anthropic-caps', () => 'key'),
      defaultModel: 'claude-instant-1',
    });
    expect(supports(provider, 'streaming')).toBe(false);
    expect(provider.generateStream).toBeUndefined();
  });
});
