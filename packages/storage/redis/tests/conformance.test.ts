import { testProvider } from '@caeher/knowledge-graph-testing/vitest';
import { describe, inject } from 'vitest';

import { createRedisCache } from '../src/index.js';

const url = inject('redisUrl');

// Sin Docker ni REDIS_URL no hay servidor real contra el que probar.
describe.skipIf(url === '')('redis', () => {
  testProvider(
    'cache',
    () => createRedisCache({ url, prefix: `kgt:${crypto.randomUUID()}` }),
    { name: 'redis cache' },
  );
});
