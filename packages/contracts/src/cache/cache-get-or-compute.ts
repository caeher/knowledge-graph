import type { ProcessingContext } from '../provider-context.js';
import { serializeForLog } from '../serialize.js';
import {
  assertCacheNamespaceCapability,
  assertCacheTtlCapability,
} from './cache-guards.js';
import { buildCacheStorageKey, resolveCacheNamespace } from './cache-key.js';
import type { CacheProvider } from './cache-provider.js';
import type {
  CacheGetOrComputeOptions,
  CacheKey,
  CacheValue,
} from './cache-types.js';

const inFlightByProvider = new WeakMap<
  CacheProvider,
  Map<string, Promise<CacheValue>>
>();

/**
 * Lee de la caché o ejecuta `compute` una sola vez por clave concurrente. Los fallos de
 * lectura o escritura en la caché se registran y degradan a recomputo sin propagar el error.
 */
export async function cacheGetOrCompute<T extends CacheValue>(
  provider: CacheProvider,
  key: CacheKey,
  compute: () => Promise<T> | T,
  options: CacheGetOrComputeOptions | undefined,
  ctx: ProcessingContext,
): Promise<T> {
  // Lectura y escritura deben usar el mismo namespace aunque solo se indique en una.
  const explicitNamespace = options?.get?.namespace ?? options?.set?.namespace;
  const namespaceOption =
    explicitNamespace === undefined ? {} : { namespace: explicitNamespace };
  const getOptions = { ...options?.get, ...namespaceOption };
  const setOptions = { ...options?.set, ...namespaceOption };
  const namespace = resolveCacheNamespace(getOptions);
  assertCacheNamespaceCapability(provider, namespace);

  const storageKey = buildCacheStorageKey(ctx, namespace, key);
  let inFlight = inFlightByProvider.get(provider);
  if (inFlight === undefined) {
    inFlight = new Map();
    inFlightByProvider.set(provider, inFlight);
  }

  const pending = inFlight.get(storageKey);
  if (pending !== undefined) {
    return (await pending) as T;
  }

  const run = (async (): Promise<CacheValue> => {
    try {
      const cached = await provider.get(key, getOptions, ctx);
      if (cached !== undefined) {
        return cached;
      }
    } catch (error) {
      ctx.logger.warn('cache get failed; recomputing', {
        key,
        namespace,
        error: serializeForLog(error),
      });
    }

    const value = await compute();
    try {
      if (options?.set?.ttlMs !== undefined) {
        assertCacheTtlCapability(provider, options.set.ttlMs);
      }
      await provider.set(key, value, setOptions, ctx);
    } catch (error) {
      ctx.logger.warn('cache set failed; returning computed value', {
        key,
        namespace,
        error: serializeForLog(error),
      });
    }
    return value;
  })();

  inFlight.set(storageKey, run);
  try {
    return (await run) as T;
  } finally {
    inFlight.delete(storageKey);
  }
}
