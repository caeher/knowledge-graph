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
  createGeminiLlmProvider,
  resolveGeminiCapabilities,
} from '../src/index.js';
import {
  observedGeminiModels,
  startGeminiConformanceServer,
} from './gemini-conformance-server.js';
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
  executionId: 'exec-gemini-test',
  logger: {
    debug() {},
    info() {},
    warn() {},
    error() {},
  },
};

defineLlmConformanceSuite({
  suiteName: 'Gemini LlmProvider',
  factory: {
    async create() {
      conformanceServer = await startGeminiConformanceServer();
      const apiKey = createSecretRef('gemini-test', () => 'gemini-recorded');
      return {
        provider: createGeminiLlmProvider({
          apiKey,
          baseUrl: conformanceServer.origin,
          defaultModel: 'default-model',
        }),
        observability: {
          get observedModels(): readonly string[] {
            return observedGeminiModels;
          },
          reset() {
            observedGeminiModels.length = 0;
          },
        },
      };
    },
  },
});

describe('createGeminiLlmProvider', () => {
  it('no expone la API key en serialización de logs', async () => {
    const server = await startGeminiConformanceServer();
    servers.push(server);
    const apiKey = createSecretRef(
      'gemini-redaction',
      () => 'gemini-live-secret',
    );
    const provider = createGeminiLlmProvider({
      apiKey,
      baseUrl: server.origin,
      defaultModel: 'gemini-test',
    });
    await provider.generate(
      { messages: [{ role: 'user', content: 'hi' }] },
      testContext,
    );
    const serialized = serializeForLog({ apiKey });
    expect(serialized).not.toContain('gemini-live-secret');
  });

  it('traduce HTTP 429 a error de provider reintetable', async () => {
    const server = await startTestHttpServer((_request, response) => {
      response.writeHead(429, { 'Retry-After': '2' });
      response.end('rate limited');
    });
    servers.push(server);
    const provider = createGeminiLlmProvider({
      apiKey: createSecretRef('gemini-429', () => 'key-test'),
      baseUrl: server.origin,
      defaultModel: 'gemini-test',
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
    const server = await startGeminiConformanceServer();
    servers.push(server);
    const provider = createGeminiLlmProvider({
      apiKey: createSecretRef('gemini-model', () => 'key-test'),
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
    const provider = createGeminiLlmProvider({
      apiKey: createSecretRef('gemini-503', () => 'key-test'),
      baseUrl: server.origin,
      defaultModel: 'gemini-test',
    });
    await expect(
      provider.generate(
        { messages: [{ role: 'user', content: 'hi' }] },
        testContext,
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphProviderError);
  });

  it('declara structured_output solo para modelos recientes', () => {
    expect(resolveGeminiCapabilities('gemini-pro')).toEqual([
      'batch',
      'streaming',
    ]);
    const provider = createGeminiLlmProvider({
      apiKey: createSecretRef('gemini-caps', () => 'key'),
      defaultModel: 'gemini-pro',
    });
    expect(supports(provider, 'structured_output')).toBe(false);
    expect(provider.generateStructured).toBeUndefined();
  });
});
