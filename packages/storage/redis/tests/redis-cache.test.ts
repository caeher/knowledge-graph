import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { createClient } from 'redis';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';

import { createRedisCache } from '../src/index.js';
import { decodeCacheValue, encodeCacheValue } from '../src/encode-value.js';

const url = inject('redisUrl');

function contextWithLogger() {
  return {
    ...createTestProcessingContext('redis'),
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  };
}

describe('serialización', () => {
  const single = Array.from({ length: 64 }, (_, index) =>
    Math.fround(Math.sin(index)),
  );
  const double = Array.from({ length: 64 }, (_, index) => Math.sin(index));

  it.each([
    ['precisión simple', { vectors: [single, single] }],
    ['precisión doble', double],
    ['lista corta', [1, 2.5]],
    ['claves reservadas', { $f32: 'x', nested: { $obj: { $f64: [1] } } }],
    ['una sola clave reservada', { $f32: 'x' }],
    ['anidadas', { $obj: { $obj: { $f64: single } } }],
    ['valores simples', [null, true, 'á', { empty: {}, list: [] }]],
  ])('conserva el valor: %s', (_name, value) => {
    expect(decodeCacheValue(encodeCacheValue(value))).toEqual(value);
  });

  it('guarda los vectores de forma compacta', () => {
    expect(encodeCacheValue(single).length).toBeLessThan(
      JSON.stringify(single).length / 2.5,
    );
  });
});

describe('sin servidor', () => {
  it('continúa sin caché y lo registra una vez', async () => {
    const ctx = contextWithLogger();
    const cache = createRedisCache({
      url: 'redis://127.0.0.1:1',
      timeoutMs: 100,
    });
    await cache.initialize?.(ctx as never);
    await cache.set('a', 1, { tags: ['t'] }, ctx);
    expect(await cache.get('a', undefined, ctx)).toBeUndefined();
    expect(await cache.getMany(['a', 'b'], undefined, ctx)).toEqual([
      undefined,
      undefined,
    ]);
    await cache.invalidateByTags(['t'], undefined, ctx);
    await cache.delete(['a'], undefined, ctx);
    expect(ctx.logger.warn).toHaveBeenCalledOnce();
    expect((await cache.healthCheck?.({} as never))?.ok).toBe(false);
    await cache.dispose?.({} as never);
  });
});

describe.skipIf(url === '')('servidor real', () => {
  const client = createClient({ url });
  beforeAll(async () => {
    await client.connect();
  });
  afterAll(async () => {
    await client.close();
  });

  it('no usa KEYS ni modifica claves ajenas a su prefijo', async () => {
    const ctx = contextWithLogger();
    const commands: string[][] = [];
    const prefix = `kgt:${crypto.randomUUID()}`;
    const foreign = `${prefix}-ajena`;
    await client.set(foreign, 'intacta');
    const cache = createRedisCache({
      prefix,
      client: {
        sendCommand: (args: string[]) => {
          commands.push(args);
          return client.sendCommand(args);
        },
      },
    });
    const keys = Array.from({ length: 1_200 }, (_, index) => String(index));
    await cache.setMany(
      keys.map((key) => ({ key, value: key, options: { tags: ['all'] } })),
      ctx,
    );
    await cache.invalidateByTags(['all'], undefined, ctx);
    expect(
      (await cache.getMany(keys, undefined, ctx)).every(
        (value) => value === undefined,
      ),
    ).toBe(true);
    expect(await client.get(foreign)).toBe('intacta');
    const text = commands.flat().join('\n');
    expect(text).not.toMatch(/'(?:KEYS|SCAN|FLUSHDB|FLUSHALL)'/i);
    expect(commands.map(([name]) => name)).not.toContain('KEYS');
    const own = `{${encodeURIComponent(prefix)}:`;
    for (const [name, , count, ...rest] of commands) {
      expect(name).toBe('EVAL');
      for (const key of rest.slice(0, Number(count))) {
        expect(key.startsWith(own)).toBe(true);
      }
    }
  });

  it('no cierra el cliente recibido', async () => {
    const cache = createRedisCache({ client });
    await cache.dispose?.({} as never);
    expect(client.isReady).toBe(true);
  });

  it('comparte las entradas entre instancias', async () => {
    const ctx = contextWithLogger();
    const prefix = `kgt:${crypto.randomUUID()}`;
    await createRedisCache({ client, prefix }).set('k', [1], undefined, ctx);
    const other = createRedisCache({ client, prefix });
    expect(await other.get('k', undefined, ctx)).toEqual([1]);
  });

  it('al recuperarse aplica lo que no pudo invalidar', async () => {
    const ctx = contextWithLogger();
    let down = false;
    const cache = createRedisCache({
      prefix: `kgt:${crypto.randomUUID()}`,
      client: {
        sendCommand: (args: string[]) =>
          down
            ? Promise.reject(new Error('connection lost'))
            : client.sendCommand(args),
      },
    });
    await cache.set('tagged', 'old', { tags: ['doc'] }, ctx);
    await cache.set('replaced', 'old', undefined, ctx);
    down = true;
    await cache.invalidateByTags(['doc'], undefined, ctx);
    await cache.set('replaced', 'new', undefined, ctx);
    down = false;
    expect(await cache.getMany(['tagged', 'replaced'], undefined, ctx)).toEqual(
      [undefined, undefined],
    );
    expect(ctx.logger.info).toHaveBeenCalledOnce();
  });
});
