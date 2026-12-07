export type { CacheProvider } from './cache-provider.js';
export {
  assertCacheNamespaceCapability,
  assertCacheTtlCapability,
} from './cache-guards.js';
export { cacheGetOrCompute } from './cache-get-or-compute.js';
export { buildCacheStorageKey, resolveCacheNamespace } from './cache-key.js';
export { estimateCacheValueSizeBytes } from './cache-size.js';
export type {
  CacheDeleteOptions,
  CacheGetOptions,
  CacheGetOrComputeOptions,
  CacheInvalidateByTagsOptions,
  CacheKey,
  CacheLimits,
  CacheNamespaceOptions,
  CacheSetManyEntry,
  CacheSetOptions,
  CacheValue,
} from './cache-types.js';
export { DEFAULT_CACHE_NAMESPACE } from './cache-types.js';
