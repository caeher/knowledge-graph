import { createTestProcessingContext } from '@knowledge-graph/testing';
import { describe, expect, it } from 'vitest';

import { createInMemoryVectorStorage } from '../src/in-memory-vector-storage.js';

describe('in-memory vector storage', () => {
  it('devuelve K resultados con filtro selectivo cuando existen candidatos suficientes', async () => {
    const provider = createInMemoryVectorStorage();
    const ctx = createTestProcessingContext(`ws-filter-${crypto.randomUUID()}`);
    const collection = 'selective';
    await provider.ensureCollection(
      {
        name: collection,
        vectorSpace: {
          model: 'test',
          dimensions: 3,
          metric: 'cosine',
          normalization: 'none',
        },
      },
      ctx,
    );

    const records = Array.from({ length: 20 }, (_, index) => ({
      id: `v-${String(index).padStart(2, '0')}`,
      vector: [index / 20, 1 - index / 20, 0] as const,
      metadata: { bucket: index % 5 === 0 ? 'match' : 'other', index },
    }));
    await provider.upsert(collection, records, ctx);

    const matches = await provider.query(
      collection,
      {
        vector: [1, 0, 0],
        limit: 3,
        filter: { op: 'eq', field: { path: 'bucket' }, value: 'match' },
      },
      ctx,
    );

    expect(matches).toHaveLength(3);
    for (const match of matches) {
      expect(match.metadata?.bucket).toBe('match');
    }
    for (let index = 1; index < matches.length; index += 1) {
      expect(matches[index - 1]!.score).toBeGreaterThanOrEqual(
        matches[index]!.score,
      );
    }
  });

  it('ordena empates de puntuación de forma determinista por identificador', async () => {
    const provider = createInMemoryVectorStorage();
    const ctx = createTestProcessingContext(`ws-ties-${crypto.randomUUID()}`);
    const collection = 'ties';
    await provider.ensureCollection(
      {
        name: collection,
        vectorSpace: {
          model: 'test',
          dimensions: 2,
          metric: 'dot',
          normalization: 'none',
        },
      },
      ctx,
    );

    await provider.upsert(
      collection,
      [
        { id: 'c', vector: [1, 0], metadata: {} },
        { id: 'a', vector: [1, 0], metadata: {} },
        { id: 'b', vector: [1, 0], metadata: {} },
      ],
      ctx,
    );

    const first = await provider.query(
      collection,
      { vector: [1, 0], limit: 3 },
      ctx,
    );
    const second = await provider.query(
      collection,
      { vector: [1, 0], limit: 3 },
      ctx,
    );

    expect(first.map((match) => match.id)).toEqual(['a', 'b', 'c']);
    expect(second.map((match) => match.id)).toEqual(['a', 'b', 'c']);
    expect(new Set(first.map((match) => match.score)).size).toBe(1);
  });
});
