import type { CacheValue } from './cache-types.js';

export function estimateCacheValueSizeBytes(value: CacheValue): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}
