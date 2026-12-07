import type { CacheCapability, CacheProvider, Provider } from '../src/index.js';
import { expectTypeOf, test } from 'vitest';

test('CacheProvider extiende Provider de cache', () => {
  const provider = {
    name: 'demo',
    version: '0.0.1',
    kind: 'cache',
    execution: 'local',
    capabilities: ['ttl', 'namespaces'],
    cacheLimits: { maxEntries: 100 },
    async get() {
      return undefined;
    },
    async set() {},
    async getMany() {
      return [];
    },
    async setMany() {},
    async delete() {},
    async invalidateByTags() {},
  } satisfies CacheProvider;

  expectTypeOf(provider).toMatchTypeOf<Provider<'cache'>>();
  expectTypeOf<'ttl'>().toMatchTypeOf<CacheCapability>();
});
