import type { VectorDistanceMetric } from '@caeher/knowledge-graph-contracts';
import { createSecretRef } from '@caeher/knowledge-graph-contracts';
import { createInMemoryVectorStorage } from '@caeher/knowledge-graph-storage-memory';
import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { describe, expect, inject, it } from 'vitest';

import { createQdrantStorage } from '../src/index.js';
import { toPointId } from '../src/point-id.js';

const url = inject('qdrantUrl');

const spec = (name: string, metric: VectorDistanceMetric = 'cosine') => ({
  name,
  vectorSpace: {
    model: 'm',
    dimensions: 3,
    metric,
    normalization: 'none' as const,
  },
});

describe('identificadores', () => {
  it('deriva siempre el mismo UUID y lo separa por espacio de trabajo', async () => {
    const id = await toPointId('ws', 'chunk:1');
    expect(id).toMatch(
      /^[\da-f]{8}-[\da-f]{4}-8[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
    );
    expect(await toPointId('ws', 'chunk:1')).toBe(id);
    expect(await toPointId('other', 'chunk:1')).not.toBe(id);
  });
});

describe('credenciales', () => {
  const secret = 'super-secret-key';
  const apiKey = createSecretRef('QDRANT_KEY', () => secret);
  const ctx = createTestProcessingContext('secrets');

  it.each([
    [
      'respuesta 401',
      async () => new Response(`bad ${secret}`, { status: 401 }),
    ],
    [
      'respuesta 500',
      async () => new Response(`bad ${secret}`, { status: 500 }),
    ],
    [
      'fallo de red',
      async () => {
        throw new TypeError(`invalid header ${secret}`);
      },
    ],
  ])('no aparecen en el error: %s', async (_name, fetch) => {
    let sent: string | undefined;
    const storage = createQdrantStorage({
      url: 'http://localhost:1',
      apiKey,
      fetch: async (_url, init) => {
        sent = new Headers(init.headers).get('api-key') ?? undefined;
        return fetch();
      },
    });
    const error: unknown = await storage
      .ensureCollection(spec('c'), ctx)
      .catch((reason: unknown) => reason);
    expect(sent).toBe(secret);
    expect(error).toBeInstanceOf(Error);
    expect(JSON.stringify(error)).not.toContain(secret);
    expect(String((error as Error).stack)).not.toContain(secret);
    const health = await storage.healthCheck?.({} as never);
    expect(health?.ok).toBe(false);
    expect(health?.message).not.toContain(secret);
  });
});

describe.skipIf(url === '')('servidor real', () => {
  const prefix = `kgt-${crypto.randomUUID()}`;
  const unusual = ['chunk:á/1', '42', 'con espacios "y" comillas', ' '];

  it('devuelve siempre los id originales', async () => {
    const ctx = createTestProcessingContext('ids');
    const storage = createQdrantStorage({ url, prefix, batchSize: 2 });
    await storage.ensureCollection(spec('ids'), ctx);
    await storage.upsert(
      'ids',
      unusual.map((id, index) => ({ id, vector: [1, index, 0] })),
      ctx,
    );
    const matches = await storage.query(
      'ids',
      { vector: [1, 0, 0], limit: 10 },
      ctx,
    );
    expect(matches.map((match) => match.id)).toEqual(unusual);
    const stored = await storage.get('ids', [...unusual, 'missing'], ctx);
    expect(stored.map((record) => record?.id)).toEqual([...unusual, undefined]);
    const page = await storage.list('ids', { limit: 10 }, ctx);
    expect(page.items.map((record) => record.id).sort()).toEqual(
      [...unusual].sort(),
    );
    await storage.delete('ids', unusual.slice(0, 3), ctx);
    expect(await storage.count('ids', undefined, ctx)).toBe(1);
  });

  it.each(['cosine', 'dot', 'euclidean'] as const)(
    'puntúa igual que el almacenamiento en memoria: %s',
    async (metric) => {
      const ctx = createTestProcessingContext(`scores-${metric}`);
      const records = Array.from({ length: 50 }, (_, index) => ({
        id: `v${String(index)}`,
        vector: [Math.sin(index), Math.cos(index * 3), (index % 7) - 3],
      }));
      const query = { vector: [0.3, -0.2, 0.9], limit: 10 };
      const results = [];
      for (const storage of [
        createInMemoryVectorStorage(),
        createQdrantStorage({ url, prefix }),
      ]) {
        await storage.ensureCollection(spec('scores', metric), ctx);
        await storage.upsert('scores', records, ctx);
        results.push(await storage.query('scores', query, ctx));
      }
      const [memory, qdrant] = results;
      expect(qdrant!.map((match) => match.id)).toEqual(
        memory!.map((match) => match.id),
      );
      for (const [index, match] of qdrant!.entries()) {
        expect(match.score).toBeCloseTo(memory![index]!.score, 5);
      }
    },
  );

  it('filtra por rango con un índice numérico', async () => {
    const ctx = createTestProcessingContext('numeric');
    const storage = createQdrantStorage({
      url,
      prefix,
      numericFields: ['stats.year'],
    });
    await storage.ensureCollection(spec('numeric'), ctx);
    await storage.upsert(
      'numeric',
      [1999, 2005.5, 2020].map((year) => ({
        id: String(year),
        vector: [1, 0, 0],
        metadata: { stats: { year } },
      })),
      ctx,
    );
    expect(
      await storage.count(
        'numeric',
        { filter: { op: 'gt', field: { path: 'stats.year' }, value: 2005 } },
        ctx,
      ),
    ).toBe(2);
  });
});
