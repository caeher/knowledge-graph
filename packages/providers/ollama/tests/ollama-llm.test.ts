import {
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
  type ProcessingContext,
  type ProviderContext,
} from '@knowledge-graph/contracts';
import { defineLlmConformanceSuite } from '@knowledge-graph/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { createOllamaLlmProvider } from '../src/create-ollama-llm-provider.js';
import {
  observedOllamaModels,
  startOllamaConformanceServer,
} from './ollama-conformance-server.js';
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
  executionId: 'exec-ollama-test',
  logger: {
    debug() {},
    info() {},
    warn() {},
    error() {},
  },
};

const providerContext: ProviderContext = {
  logger: testContext.logger,
  events: { emit() {} },
  providers: {
    resolve() {
      throw new Error('not used');
    },
  },
};

defineLlmConformanceSuite({
  suiteName: 'Ollama LlmProvider',
  factory: {
    async create() {
      conformanceServer = await startOllamaConformanceServer();
      return {
        provider: createOllamaLlmProvider({
          baseUrl: conformanceServer.origin,
          defaultModel: 'default-model',
        }),
        observability: {
          get observedModels(): readonly string[] {
            return observedOllamaModels;
          },
          reset() {
            observedOllamaModels.length = 0;
          },
        },
      };
    },
  },
});

describe('createOllamaLlmProvider', () => {
  it('rechaza un modelo que no está en /api/tags', async () => {
    const server = await startOllamaConformanceServer();
    servers.push(server);
    const provider = createOllamaLlmProvider({
      baseUrl: server.origin,
      defaultModel: 'default-model',
    });
    await expect(
      provider.generate(
        {
          messages: [{ role: 'user', content: 'hi' }],
          model: 'missing-model',
        },
        testContext,
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphNotFoundError);
  });

  it('healthCheck falla si el modelo por defecto no está disponible', async () => {
    const server = await startTestHttpServer((request, response) => {
      if (request.url?.startsWith('/api/tags')) {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ models: [{ name: 'other-model' }] }));
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(server);
    const provider = createOllamaLlmProvider({
      baseUrl: server.origin,
      defaultModel: 'default-model',
    });
    const result = await provider.healthCheck?.(providerContext);
    expect(result?.ok).toBe(false);
  });

  it('falla si no hay modelo configurado', async () => {
    const server = await startOllamaConformanceServer();
    servers.push(server);
    const provider = createOllamaLlmProvider({ baseUrl: server.origin });
    await expect(
      provider.generate(
        { messages: [{ role: 'user', content: 'hi' }] },
        testContext,
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphConfigurationError);
  });
});

const live =
  process.env['KG_OLLAMA_LLM_LIVE'] === '1' &&
  process.env['OLLAMA_MODEL'] !== undefined;

describe.skipIf(!live)('Ollama live (KG_OLLAMA_LLM_LIVE=1)', () => {
  it('realiza una generación breve contra Ollama local', async () => {
    const provider = createOllamaLlmProvider({
      baseUrl: process.env['OLLAMA_BASE_URL'] ?? 'http://127.0.0.1:11434',
      defaultModel: process.env['OLLAMA_MODEL'] ?? 'llama3.2',
    });
    const result = await provider.generate(
      { messages: [{ role: 'user', content: 'Reply with exactly: pong' }] },
      testContext,
      { maxOutputTokens: 16 },
    );
    expect(result.text.toLowerCase()).toContain('pong');
  });
});
