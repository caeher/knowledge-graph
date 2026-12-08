import {
  createSecretRef,
  type VectorFilter,
  type VectorRecord,
} from '@caeher/knowledge-graph-contracts';
import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { describe, expect, inject, it } from 'vitest';

import { createChromaStorage } from '../src/index.js';
import { compileVectorFilter } from '../src/compile-filter.js';

const url = inject('chromaUrl');
const spec = {
  name: 'c',
  vectorSpace: {
    model: 'm',
    dimensions: 2,
    metric: 'cosine',
    normalization: 'none',
  },
} as const;
const exists: VectorFilter = { op: 'exists', field: { path: 'a' } };

describe('traducción de filtros', () => {
  it('resuelve sin consultar las condiciones constantes', async () => {
    expect(await compileVectorFilter({ op: 'and', filters: [] })).toBe(true);
    expect(await compileVectorFilter({ op: 'or', filters: [] })).toBe(false);
    expect(
      await compileVectorFilter({ op: 'in', field: { path: 'a' }, values: [] }),
    ).toBe(false);
  });

  it('escribe los enteros como decimales', async () => {
    const where = await compileVectorFilter({
      op: 'gt',
      field: { path: 'a' },
      value: 1,
    });
    expect(JSON.stringify(where)).toBe('{"n:a":{"$gt":1.0}}');
  });
});

describe('capacidades y credenciales', () => {
  const ctx = createTestProcessingContext('unit');

  it('rechaza un operador no admitido, también dentro de otros', async () => {
    const storage = createChromaStorage({ url: 'http://localhost:1' });
    for (const filter of [exists, { op: 'not', filter: exists } as const]) {
      const error = { code: 'unsupported_capability' };
      await expect(
        storage.query('c', { vector: [1, 0], limit: 1, filter }, ctx),
      ).rejects.toMatchObject(error);
      await expect(storage.count('c', { filter }, ctx)).rejects.toMatchObject(
        error,
      );
      await expect(
        storage.deleteByFilter('c', filter, ctx),
      ).rejects.toMatchObject(error);
      await expect(
        storage.list('c', { limit: 1, filter }, ctx),
      ).rejects.toMatchObject(error);
    }
  });

  it('no incluye la clave en los errores', async () => {
    const secret = 'chroma-secret';
    const storage = createChromaStorage({
      url: 'http://localhost:1',
      apiKey: createSecretRef('CHROMA_KEY', () => secret),
      apiKeyHeader: 'authorization',
      fetch: async (_url, init) =>
        new Response(new Headers(init.headers).get('authorization'), {
          status: 500,
        }),
    });
    const error: unknown = await storage
      .ensureCollection(spec, ctx)
      .catch((reason: unknown) => reason);
    expect(String(error)).toContain('[redacted]');
    expect(JSON.stringify(error)).not.toContain(secret);
  });
});

describe.skipIf(url === '')('servidor real', () => {
  it('divide las escrituras en lotes y pagina todos los registros', async () => {
    const ctx = createTestProcessingContext('batches');
    const sizes: number[] = [];
    const storage = createChromaStorage({
      url,
      prefix: `kgt-${crypto.randomUUID()}`,
      batchSize: 10,
      fetch: (target, init) => {
        if (target.endsWith('/upsert')) {
          const body = JSON.parse(String(init.body)) as { ids: string[] };
          sizes.push(body.ids.length);
        }
        return fetch(target, init);
      },
    });
    await storage.ensureCollection(spec, ctx);
    const records: VectorRecord[] = Array.from({ length: 25 }, (_, index) => ({
      id: `v${String(index)}`,
      vector: [1, index],
      metadata: { even: index % 2 === 0 },
    }));
    await storage.upsert('c', records, ctx);
    expect(sizes).toEqual([10, 10, 5]);

    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await storage.list('c', { limit: 7, cursor }, ctx);
      seen.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor;
    } while (cursor !== undefined);
    expect(seen.sort()).toEqual(records.map((record) => record.id).sort());

    const even = { op: 'eq', field: { path: 'even' }, value: true } as const;
    await storage.deleteByFilter('c', even, ctx);
    expect(await storage.count('c', undefined, ctx)).toBe(12);
  });
});
