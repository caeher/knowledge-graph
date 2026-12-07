import { assertCapability } from '../provider-capabilities.js';
import type { CacheProvider } from './cache-provider.js';
import { DEFAULT_CACHE_NAMESPACE } from './cache-types.js';

export function assertCacheNamespaceCapability(
  provider: CacheProvider,
  namespace: string,
): void {
  if (namespace !== DEFAULT_CACHE_NAMESPACE) {
    assertCapability(provider, 'namespaces');
  }
}

export function assertCacheTtlCapability(
  provider: CacheProvider,
  ttlMs: number | undefined,
): void {
  if (ttlMs !== undefined) {
    assertCapability(provider, 'ttl');
  }
}
