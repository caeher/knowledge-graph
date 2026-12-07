import { describe, expect, it, vi } from 'vitest';

import {
  cacheGetOrCompute,
  type CacheProvider,
  type ProcessingContext,
} from '../src/index.js';

function createTestContext(): ProcessingContext {
  return {
    signal: new AbortController().signal,
    workspace: { root: `/ws/${crypto.randomUUID()}` },
    executionId: 'test-exec',
    logger: {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    },
  };
}

describe('cacheGetOrCompute', () => {
  it('deduplica cálculos concurrentes con la misma clave', async () => {
    const ctx = createTestContext();
    let computeCount = 0;
    const storage = new Map<string, unknown>();
    const provider: CacheProvider = {
      name: 'dedupe',
      version: '1.0.0',
      kind: 'cache',
      execution: 'local',
      capabilities: ['ttl', 'namespaces'],
      async get(key) {
        return storage.get(key) as never;
      },
      async set(key, value) {
        storage.set(key, value);
      },
      async getMany() {
        return [];
      },
      async setMany() {},
      async delete() {},
      async invalidateByTags() {},
    };

    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const compute = async () => {
      computeCount += 1;
      await gate;
      return { n: computeCount };
    };

    const first = cacheGetOrCompute(provider, 'k1', compute, undefined, ctx);
    const second = cacheGetOrCompute(provider, 'k1', compute, undefined, ctx);
    await Promise.resolve();
    expect(computeCount).toBe(1);
    release?.();
    const [a, b] = await Promise.all([first, second]);

    expect(computeCount).toBe(1);
    expect(a).toEqual({ n: 1 });
    expect(b).toEqual({ n: 1 });
  });

  it('degrada a recomputo si get o set fallan sin propagar el error', async () => {
    const ctx = createTestContext();
    let computeCount = 0;
    const provider: CacheProvider = {
      name: 'faulty',
      version: '1.0.0',
      kind: 'cache',
      execution: 'local',
      capabilities: ['ttl', 'namespaces'],
      async get() {
        throw new Error('cache read down');
      },
      async set() {
        throw new Error('cache write down');
      },
      async getMany() {
        return [];
      },
      async setMany() {},
      async delete() {},
      async invalidateByTags() {},
    };

    const value = await cacheGetOrCompute(
      provider,
      'resilient',
      () => {
        computeCount += 1;
        return { ok: true };
      },
      undefined,
      ctx,
    );

    expect(computeCount).toBe(1);
    expect(value).toEqual({ ok: true });
    expect(ctx.logger.warn).toHaveBeenCalled();
  });
});
