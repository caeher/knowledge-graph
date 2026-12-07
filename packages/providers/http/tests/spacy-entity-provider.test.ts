import { KnowledgeGraphConfigurationError } from '@knowledge-graph/contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { createSpacyEntityProvider } from '../src/create-spacy-entity-provider.js';
import { startKgeReferenceServer } from '../src/reference-server.js';
import type { KgeReferenceServer } from '../src/reference-server.js';
import { defineEntityConformanceSuite } from './entity-conformance.js';
import { createTestContext } from './helpers.js';

let server: KgeReferenceServer | undefined;

afterEach(async () => {
  if (server !== undefined) {
    await server.close();
    server = undefined;
  }
});

async function createInitializedProvider(origin: string) {
  const provider = createSpacyEntityProvider({
    baseUrl: origin,
    allowPrivateAddresses: true,
  });
  await provider.initialize?.({
    logger: createTestContext('init').logger,
    events: { emit: () => undefined },
    providers: {
      resolve: () => {
        throw new Error('not used');
      },
    },
  });
  return provider;
}

defineEntityConformanceSuite(
  {
    async create() {
      server = await startKgeReferenceServer();
      return createInitializedProvider(server.origin);
    },
  },
  () => createTestContext('spacy-conformance'),
);

describe('createSpacyEntityProvider', () => {
  it('rechaza versiones de protocolo incompatibles al inicializar', async () => {
    server = await startKgeReferenceServer({ protocolVersion: '2.0.0' });
    const provider = createSpacyEntityProvider({
      baseUrl: server.origin,
      allowPrivateAddresses: true,
    });
    await expect(
      provider.initialize?.({
        logger: createTestContext('init-fail').logger,
        events: { emit: () => undefined },
        providers: {
          resolve: () => {
            throw new Error('not used');
          },
        },
      }),
    ).rejects.toBeInstanceOf(KnowledgeGraphConfigurationError);
  });

  it('rechaza respuestas inválidas antes de mapear menciones', async () => {
    server = await startKgeReferenceServer();
    const brokenFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('entities/extract')) {
        return new Response(JSON.stringify({ documentId: 'x', chunkId: 'y' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return fetch(url, init);
    };
    const provider = createSpacyEntityProvider({
      baseUrl: server.origin,
      allowPrivateAddresses: true,
      fetch: brokenFetch,
    });
    await provider.initialize?.({
      logger: createTestContext('init-broken').logger,
      events: { emit: () => undefined },
      providers: {
        resolve: () => {
          throw new Error('not used');
        },
      },
    });
    await expect(
      provider.extract(
        {
          documentId: 'd',
          chunkId: 'c',
          text: 'Microsoft',
          chunkRange: { start: 0, end: 9 },
        },
        createTestContext('invalid-response'),
      ),
    ).rejects.toThrow();
  });
});
