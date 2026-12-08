import { setTimeout as delay } from 'node:timers/promises';

import { defineCacheConformanceSuite } from '@knowledge-graph/testing';
import { describe, inject } from 'vitest';

import { createRedisCache } from '../src/index.js';

const url = inject('redisUrl');

// Sin Docker ni REDIS_URL no hay servidor real contra el que probar.
describe.skipIf(url === '')('redis', () => {
  defineCacheConformanceSuite({
    suiteName: 'redis cache',
    factory: {
      create: () =>
        createRedisCache({ url, prefix: `kgt:${crypto.randomUUID()}` }),
      dispose: async (provider) => {
        await provider.dispose?.({} as never);
      },
      advanceTime: async (milliseconds) => {
        await delay(milliseconds + 50);
      },
    },
  });
});
