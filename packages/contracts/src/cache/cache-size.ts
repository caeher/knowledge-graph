import { stringifyForJson } from '../serialize.js';

import type { CacheValue } from './cache-types.js';

export function estimateCacheValueSizeBytes(value: CacheValue): number {
  return new TextEncoder().encode(stringifyForJson(value)).length;
}
