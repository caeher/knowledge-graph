import type { ProcessingContext } from '../provider-context.js';
import type { CacheKey, CacheNamespaceOptions } from './cache-types.js';
import { DEFAULT_CACHE_NAMESPACE } from './cache-types.js';

export function resolveCacheNamespace(
  options: CacheNamespaceOptions | undefined,
): string {
  return options?.namespace ?? DEFAULT_CACHE_NAMESPACE;
}

export function buildCacheStorageKey(
  ctx: ProcessingContext,
  namespace: string,
  key: CacheKey,
): string {
  return `${ctx.workspace.root}\u0000${namespace}\u0000${key}`;
}
