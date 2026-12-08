import type {
  CacheProvider,
  GraphStorageProvider,
  VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import {
  createInMemoryCache,
  createInMemoryGraphStorage,
  createInMemoryVectorStorage,
  type InMemoryCacheOptions,
  type InMemoryGraphStorageOptions,
  type InMemoryVectorStorageOptions,
} from '@caeher/knowledge-graph-memory-engine';

export {
  createInMemoryCache,
  createInMemoryGraphStorage,
  createInMemoryVectorStorage,
  type InMemoryCacheOptions,
  type InMemoryGraphStorageOptions,
  type InMemoryVectorStorageOptions,
};

/** Permite usar `new X(opciones)` sobre una factoría de providers. */
function constructorFor<O, P extends object>(
  create: (options?: O) => P,
): new (options?: O) => P {
  return class {
    constructor(options?: O) {
      return create(options);
    }
  } as unknown as new (options?: O) => P;
}

/** Equivale a {@link createInMemoryGraphStorage}. */
export const MemoryStorage: new (
  options?: InMemoryGraphStorageOptions,
) => GraphStorageProvider = constructorFor(createInMemoryGraphStorage);

/** Equivale a {@link createInMemoryVectorStorage}. */
export const MemoryVectorStorage: new (
  options?: InMemoryVectorStorageOptions,
) => VectorStorageProvider = constructorFor(createInMemoryVectorStorage);

/** Equivale a {@link createInMemoryCache}. */
export const MemoryCache: new (
  options?: InMemoryCacheOptions,
) => CacheProvider = constructorFor(createInMemoryCache);
