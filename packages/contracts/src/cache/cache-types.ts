import type { JsonValue } from '@caeher/knowledge-graph-graph-model';

export type CacheKey = string;

export const DEFAULT_CACHE_NAMESPACE = 'default' as const;

/** Valor serializable almacenable en caché (artefactos de pipeline, embeddings cacheados, etc.). */
export type CacheValue = JsonValue;

export interface CacheLimits {
  readonly maxEntries?: number | undefined;
  readonly maxApproximateBytes?: number | undefined;
}

export interface CacheNamespaceOptions {
  readonly namespace?: string | undefined;
}

export type CacheGetOptions = CacheNamespaceOptions;

export interface CacheSetOptions extends CacheNamespaceOptions {
  readonly ttlMs?: number | undefined;
  readonly tags?: readonly string[] | undefined;
  /**
   * Tamaño aproximado en bytes para políticas LRU por memoria.
   * Si se omite, las implementaciones pueden estimarlo.
   */
  readonly approximateSizeBytes?: number | undefined;
}

export interface CacheSetManyEntry {
  readonly key: CacheKey;
  readonly value: CacheValue;
  readonly options?: CacheSetOptions | undefined;
}

export type CacheDeleteOptions = CacheNamespaceOptions;

export type CacheInvalidateByTagsOptions = CacheNamespaceOptions;

export interface CacheGetOrComputeOptions {
  readonly get?: CacheGetOptions | undefined;
  readonly set?: CacheSetOptions | undefined;
}
