import { gzipSync } from 'node:zlib';

import {
  KnowledgeGraphConfigurationError,
  KnowledgeGraphValidationError,
} from '@caeher/knowledge-graph-contracts';
import { describe, expect, it } from 'vitest';

import {
  createKeyBERTKeywordProvider,
  createSentenceTransformerEmbeddingProvider,
  createSpacyEntityProvider,
  startKgeReferenceServer,
} from '../src/index.js';
import { createTestContext } from './helpers.js';

const descriptor = {
  protocol: 'knowledge-graph-extraction',
  protocolVersion: '1.0.0',
  serviceVersion: '1',
  operations: ['entities.extract', 'keywords.extract', 'embeddings.embed'],
};

/** Servicio simulado: descriptor y respuesta única a las operaciones. */
function service(
  overrides: object,
  respond: (body: never) => unknown = () => ({}),
) {
  return {
    baseUrl: 'https://kge.example/api',
    fetch: async (input: string | URL, init?: RequestInit) => {
      if (String(input).endsWith('/descriptor')) {
        return Response.json({ ...descriptor, ...overrides });
      }
      const result = respond(JSON.parse(String(init?.body)) as never);
      return result instanceof Response ? result : Response.json(result);
    },
  };
}

const ctx = createTestContext('regressions');
const chunk = {
  documentId: 'd',
  chunkId: 'c',
  text: '🧠 Acme',
  chunkRange: { start: 0, end: 7 },
};
const reply = (mention: object, root = {}) => ({
  documentId: 'd',
  chunkId: 'c',
  mentions: [
    {
      text: 'Acme',
      type: 'organization',
      confidence: 1,
      range: { start: 3, end: 7 },
      method: 'rules',
      ...mention,
    },
  ],
  ...root,
});

describe('negociación', () => {
  it('acepta bloques ausentes y valores de versiones menores posteriores', async () => {
    const provider = createSpacyEntityProvider(
      service(
        {
          protocolVersion: '1.3.0',
          operations: ['entities.extract', 'future.op'],
          entity: { methods: ['rules', 'future'], allowedTypes: ['x'] },
        },
        () => reply({}),
      ),
    );
    // Sin `initialize`, el descriptor se carga en la primera llamada.
    const result = await provider.extract(chunk, ctx);
    expect(result.mentions).toHaveLength(1);
  });

  it('informa la versión incompatible aunque cambie el resto del descriptor', async () => {
    const provider = createSpacyEntityProvider(
      service({ protocolVersion: '2.0.0', operations: { a: 1 }, entity: 3 }),
    );
    await expect(provider.extract(chunk, ctx)).rejects.toThrow(/major version/);
  });

  it('initialize y healthCheck detectan una operación ausente', async () => {
    const provider = createSpacyEntityProvider(
      service({ operations: ['keywords.extract'] }),
    );
    await expect(provider.initialize!({} as never)).rejects.toBeInstanceOf(
      KnowledgeGraphConfigurationError,
    );
    expect(await provider.healthCheck!({} as never)).toMatchObject({
      ok: false,
    });
  });
});

describe('respuestas', () => {
  it.each([
    ['rango en puntos de código', reply({ range: { start: 2, end: 6 } })],
    ['rango fuera del texto', reply({ range: { start: 3, end: 70 } })],
    ['otro documento', reply({}, { documentId: 'otro' })],
    ['sin confianza', reply({ confidence: undefined })],
  ])('rechaza %s', async (_name, response) => {
    const provider = createSpacyEntityProvider(service({}, () => response));
    await expect(provider.extract(chunk, ctx)).rejects.toBeInstanceOf(
      KnowledgeGraphValidationError,
    );
  });

  it('descarta tipos no permitidos', async () => {
    const provider = createSpacyEntityProvider(service({}, () => reply({})));
    const result = await provider.extract(chunk, ctx, {
      schema: { allowedTypes: ['person'] },
    });
    expect(result.mentions).toEqual([]);
  });

  it('conserva los campos de un error de validación', async () => {
    const provider = createSpacyEntityProvider(
      service({}, () =>
        Response.json(
          {
            error: {
              code: 'validation_error',
              message: 'm',
              fields: [{ path: 'text', reason: 'vacío' }],
            },
          },
          { status: 400 },
        ),
      ),
    );
    await expect(provider.extract(chunk, ctx)).rejects.toMatchObject({
      issues: [{ path: 'text', reason: 'vacío' }],
    });
  });

  it('admite gzip ya descomprimido por fetch o sin descomprimir', async () => {
    const headers = { 'content-encoding': 'gzip' };
    const body = JSON.stringify(reply({}));
    for (const payload of [body, gzipSync(body)]) {
      const provider = createSpacyEntityProvider(
        service({}, () => new Response(payload, { headers })),
      );
      expect((await provider.extract(chunk, ctx)).mentions).toHaveLength(1);
    }
  });

  it('comprime peticiones hacia un servidor real', async () => {
    const server = await startKgeReferenceServer();
    try {
      const provider = createSpacyEntityProvider({
        baseUrl: server.origin,
        allowPrivateAddresses: true,
        compressRequestBodies: true,
        acceptCompressedResponses: true,
      });
      const text = 'Microsoft';
      const result = await provider.extract({ ...chunk, text }, ctx);
      expect(result.mentions).toHaveLength(1);
    } finally {
      await server.close();
    }
  });
});

describe('keywords', () => {
  it('aplica todas las opciones aunque el servicio las ignore', async () => {
    const source = 'grafo nodo grafo de datos';
    const keyword = (canonical: string, ...starts: number[]) => ({
      canonical,
      score: 0.5,
      method: 'yake',
      appearances: starts.map((start) => ({
        surface: canonical,
        range: { start, end: start + canonical.length },
      })),
    });
    const provider = createKeyBERTKeywordProvider(
      service({}, () => ({
        documentId: 'd',
        language: 'es',
        method: 'yake',
        keywords: [
          keyword('grafo', 0, 11),
          keyword('nodo', 6),
          keyword('grafo de datos', 11),
        ],
      })),
    );
    const extract = async (options: object) =>
      (
        await provider.extract({ documentId: 'd', source }, ctx, options)
      ).keywords.map((item) => item.canonical);
    expect(await extract({ minFrequency: 2 })).toEqual(['grafo']);
    expect(
      await extract({ maxNgram: 1, additionalStopwords: ['nodos'] }),
    ).toEqual(['grafo']);
    expect(await extract({ maxKeywords: 1 })).toHaveLength(1);
  });
});

describe('embeddings', () => {
  const space = { model: 'm', dimensions: 2, normalization: 'unit' as const };
  const embedding = { model: 'm', dimensions: 2, normalization: 'l2' };
  const items = Array.from({ length: 5 }, (_, index) => ({
    text: String(index),
    kind: 'document' as const,
  }));

  it('respeta el lote remoto y trata unit como l2', async () => {
    const sizes: number[] = [];
    const provider = createSentenceTransformerEmbeddingProvider({
      ...service(
        { embedding: { ...embedding, maxBatchSize: 2 } },
        (body: { items: unknown[] }) => {
          sizes.push(body.items.length);
          return { model: 'm', vectors: body.items.map(() => [1, 0]) };
        },
      ),
      embeddingVectorSpace: space,
    });
    expect((await provider.embed({ items }, ctx)).vectors).toHaveLength(5);
    expect(sizes).toEqual([2, 2, 1]);
  });

  it('rechaza otra normalización, filas de menos y señales canceladas', async () => {
    const create = (remote: object) =>
      createSentenceTransformerEmbeddingProvider({
        ...service({ embedding: remote }, () => ({ model: 'm', vectors: [] })),
        embeddingVectorSpace: space,
      });
    await expect(
      create({ ...embedding, normalization: 'none' }).embed({ items }, ctx),
    ).rejects.toThrow(/normalization/);
    await expect(create(embedding).embed({ items }, ctx)).rejects.toMatchObject(
      { code: 'provider' },
    );
    await expect(
      create(embedding).embed({ items }, ctx, { signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ code: 'cancelled' });
  });
});
