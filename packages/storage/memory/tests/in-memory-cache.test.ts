import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { describe, expect, it } from 'vitest';

import { createInMemoryCache } from '../src/index.js';

describe('createInMemoryCache LRU', () => {
  it('evicta la entrada menos reciente al superar maxEntries', async () => {
    const cache = createInMemoryCache({
      maxEntries: 2,
      maxApproximateBytes: 0,
    });
    const ctx = createTestProcessingContext(`lru-${crypto.randomUUID()}`);

    await cache.set('a', 1, undefined, ctx);
    await cache.set('b', 2, undefined, ctx);
    expect(await cache.get('a', undefined, ctx)).toBe(1);
    await cache.set('c', 3, undefined, ctx);

    expect(await cache.get('b', undefined, ctx)).toBeUndefined();
    expect(await cache.get('a', undefined, ctx)).toBe(1);
    expect(await cache.get('c', undefined, ctx)).toBe(3);
  });

  it('evicta por tamaño aproximado cuando supera maxApproximateBytes', async () => {
    const cache = createInMemoryCache({
      maxEntries: 0,
      maxApproximateBytes: 10,
    });
    const ctx = createTestProcessingContext(`bytes-${crypto.randomUUID()}`);

    await cache.set(
      'big',
      { payload: '1234567890' },
      { approximateSizeBytes: 8 },
      ctx,
    );
    await cache.set('small', 1, { approximateSizeBytes: 4 }, ctx);

    expect(await cache.get('big', undefined, ctx)).toBeUndefined();
    expect(await cache.get('small', undefined, ctx)).toBe(1);
  });
});
