import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createPgVectorStorage } from '../src/index.js';
import {
  createTestPool,
  disposeStorage,
  loadPgVectorTestConfig,
  uniqueSchema,
} from './helpers.js';

const config = loadPgVectorTestConfig();

const space = (dimensions: number) => ({
  model: 'm',
  dimensions,
  metric: 'cosine' as const,
  normalization: 'none' as const,
});

describe.skipIf(config.skip)('búsqueda en pgvector', () => {
  let pool: Pool;
  beforeAll(() => {
    pool = createTestPool();
  });
  afterAll(() => pool.end());

  for (const index of [
    { type: 'hnsw', m: 4, efConstruction: 8, efSearch: 4 },
    { type: 'ivfflat', lists: 20, probes: 1, buildAfterRows: 100 },
  ] as const) {
    it(`un filtro selectivo con ${index.type} devuelve todos los disponibles`, async () => {
      const ctx = createTestProcessingContext('selective');
      const storage = createPgVectorStorage({
        pool,
        schema: uniqueSchema('kgsel'),
        index,
      });
      await storage.ensureCollection({ name: 'c', vectorSpace: space(2) }, ctx);
      // Los elementos raros son los más alejados de la consulta.
      await storage.upsert(
        'c',
        Array.from({ length: 2_000 }, (_, position) => {
          const angle = (position / 2_000) * Math.PI;
          return {
            id: `v${String(position).padStart(4, '0')}`,
            vector: [Math.cos(angle), Math.sin(angle)],
            metadata: { rare: position >= 1_992 },
          };
        }),
        ctx,
      );
      const matches = await storage.query(
        'c',
        {
          vector: [1, 0],
          limit: 8,
          filter: { op: 'eq', field: { path: 'rare' }, value: true },
        },
        ctx,
      );
      expect(matches.map((match) => match.id).sort()).toEqual(
        Array.from({ length: 8 }, (_, offset) => `v${String(1_992 + offset)}`),
      );
    });
  }

  it('avisa si se prefiere no repetir la búsqueda', async () => {
    const warn = vi.fn();
    const base = createTestProcessingContext('warn');
    const ctx = { ...base, logger: { ...base.logger, warn } };
    const storage = createPgVectorStorage({
      pool,
      schema: uniqueSchema('kgwarn'),
      onShortResults: 'warn',
    });
    await storage.ensureCollection({ name: 'c', vectorSpace: space(2) }, ctx);
    await storage.upsert('c', [{ id: 'a', vector: [1, 0] }], ctx);
    await storage.query('c', { vector: [1, 0], limit: 5 }, ctx);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('indexa con halfvec las dimensiones que vector no admite', async () => {
    const ctx = createTestProcessingContext('half');
    const schema = uniqueSchema('kghalf');
    const storage = createPgVectorStorage({ pool, schema });
    await storage.ensureCollection(
      { name: 'big', vectorSpace: space(3_072) },
      ctx,
    );
    const { rows } = await pool.query<{ column_type: string }>(
      `SELECT column_type FROM "${schema}".vector_collections`,
    );
    expect(rows).toEqual([{ column_type: 'halfvec' }]);
    await expect(
      storage.ensureCollection(
        { name: 'huge', vectorSpace: space(5_000) },
        ctx,
      ),
    ).rejects.toThrow(/type: "none"/);
  });

  it('puntúa con 0 la similitud coseno de un vector nulo', async () => {
    const ctx = createTestProcessingContext('zero');
    const storage = createPgVectorStorage({
      pool,
      schema: uniqueSchema('kgzero'),
    });
    await storage.ensureCollection({ name: 'c', vectorSpace: space(2) }, ctx);
    await storage.upsert(
      'c',
      [
        { id: 'zero', vector: [0, 0] },
        { id: 'opposite', vector: [-1, 0] },
        { id: 'same', vector: [1, 0] },
      ],
      ctx,
    );
    const matches = await storage.query('c', { vector: [1, 0], limit: 3 }, ctx);
    expect(matches.map(({ id, score }) => [id, score])).toEqual([
      ['same', 1],
      ['zero', 0],
      ['opposite', -1],
    ]);
  });

  it('crea la misma colección una sola vez desde varios procesos', async () => {
    const ctx = createTestProcessingContext('race');
    const schema = uniqueSchema('kgrace');
    const storages = Array.from({ length: 4 }, () =>
      createPgVectorStorage({ pool, schema }),
    );
    await Promise.all(
      storages.map((storage) =>
        storage.ensureCollection({ name: 'c', vectorSpace: space(2) }, ctx),
      ),
    );
    expect(await storages[0]!.listCollections?.(ctx)).toHaveLength(1);
  });

  it('detecta una colección recreada por otra instancia', async () => {
    const ctx = createTestProcessingContext('recreated');
    const schema = uniqueSchema('kgrec');
    const first = createPgVectorStorage({ pool, schema });
    const second = createPgVectorStorage({ pool, schema });
    await first.ensureCollection({ name: 'c', vectorSpace: space(2) }, ctx);
    await first.upsert('c', [{ id: 'a', vector: [1, 0] }], ctx);
    await second.dropCollection('c', ctx);
    await second.ensureCollection({ name: 'c', vectorSpace: space(3) }, ctx);
    expect(await first.count('c', undefined, ctx)).toBe(0);
    await second.dropCollection('c', ctx);
    await expect(first.count('c', undefined, ctx)).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('no cierra el pool recibido', async () => {
    const storage = createPgVectorStorage({
      pool,
      schema: uniqueSchema('kgpool'),
    });
    await storage.initialize?.({} as never);
    await disposeStorage(storage);
    expect((await pool.query('SELECT 1 AS ok')).rows).toEqual([{ ok: 1 }]);
  });
});
