import {
  assertNotCancelled,
  assertCacheNamespaceCapability,
  assertCacheTtlCapability,
  buildCacheStorageKey,
  estimateCacheValueSizeBytes,
  resolveCacheNamespace,
  type CacheKey,
  type CacheLimits,
  type CacheProvider,
  type CacheSetOptions,
  type CacheValue,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import type { JsonValue } from '@caeher/knowledge-graph-graph-model';

export interface InMemoryCacheOptions {
  readonly name?: string | undefined;
  readonly capabilities?: CacheProvider['capabilities'];
  readonly maxEntries?: number | undefined;
  readonly maxApproximateBytes?: number | undefined;
}

interface StoredCacheEntry {
  value: CacheValue;
  expiresAtMs: number | undefined;
  sizeBytes: number;
  tags: readonly string[];
  namespace: string;
}

interface WorkspaceCacheState {
  entries: Map<string, StoredCacheEntry>;
  tagIndex: Map<string, Set<string>>;
  approximateBytes: number;
}

const DEFAULT_CAPABILITIES: CacheProvider['capabilities'] = [
  'ttl',
  'namespaces',
];

function workspaceKey(ctx: ProcessingContext): string {
  return ctx.workspace.root;
}

function cloneCacheValue(value: CacheValue): CacheValue {
  return structuredClone(value) as JsonValue;
}

function isExpired(entry: StoredCacheEntry, nowMs: number): boolean {
  return entry.expiresAtMs !== undefined && entry.expiresAtMs <= nowMs;
}

function storageKeyFromParts(
  ctx: ProcessingContext,
  namespace: string,
  key: CacheKey,
): string {
  return buildCacheStorageKey(ctx, namespace, key);
}

/**
 * Implementación de referencia en memoria del contrato {@link CacheProvider} con política
 * LRU, límites por entradas y tamaño aproximado, TTL e invalidación por etiquetas.
 */
export function createInMemoryCache(
  options: InMemoryCacheOptions = {},
): CacheProvider {
  const capabilities = options.capabilities ?? DEFAULT_CAPABILITIES;
  const maxEntries = options.maxEntries ?? 10_000;
  const maxApproximateBytes = options.maxApproximateBytes ?? 64 * 1024 * 1024;
  const cacheLimits: CacheLimits = {
    maxEntries,
    maxApproximateBytes,
  };

  const workspaces = new Map<string, WorkspaceCacheState>();

  function getWorkspace(ctx: ProcessingContext): WorkspaceCacheState {
    assertNotCancelled(ctx);
    const key = workspaceKey(ctx);
    let state = workspaces.get(key);
    if (state === undefined) {
      state = {
        entries: new Map(),
        tagIndex: new Map(),
        approximateBytes: 0,
      };
      workspaces.set(key, state);
    }
    return state;
  }

  function removeEntry(state: WorkspaceCacheState, storageKey: string): void {
    const entry = state.entries.get(storageKey);
    if (entry === undefined) {
      return;
    }
    state.entries.delete(storageKey);
    state.approximateBytes -= entry.sizeBytes;
    for (const tag of entry.tags) {
      const keys = state.tagIndex.get(tag);
      if (keys === undefined) {
        continue;
      }
      keys.delete(storageKey);
      if (keys.size === 0) {
        state.tagIndex.delete(tag);
      }
    }
  }

  function touchEntry(state: WorkspaceCacheState, storageKey: string): void {
    const entry = state.entries.get(storageKey);
    if (entry === undefined) {
      return;
    }
    state.entries.delete(storageKey);
    state.entries.set(storageKey, entry);
  }

  function evictWhileOverLimit(state: WorkspaceCacheState): void {
    while (
      (maxEntries > 0 && state.entries.size > maxEntries) ||
      (maxApproximateBytes > 0 && state.approximateBytes > maxApproximateBytes)
    ) {
      const oldestKey = state.entries.keys().next().value as string | undefined;
      if (oldestKey === undefined) {
        break;
      }
      removeEntry(state, oldestKey);
    }
  }

  function readEntry(
    state: WorkspaceCacheState,
    storageKey: string,
    nowMs: number,
  ): CacheValue | undefined {
    const entry = state.entries.get(storageKey);
    if (entry === undefined) {
      return undefined;
    }
    if (isExpired(entry, nowMs)) {
      removeEntry(state, storageKey);
      return undefined;
    }
    touchEntry(state, storageKey);
    return cloneCacheValue(entry.value);
  }

  function writeEntry(
    state: WorkspaceCacheState,
    storageKey: string,
    namespace: string,
    value: CacheValue,
    entryOptions: CacheSetOptions | undefined,
    nowMs: number,
  ): void {
    const ttlMs = entryOptions?.ttlMs;
    const tags = entryOptions?.tags ?? [];
    const sizeBytes =
      entryOptions?.approximateSizeBytes ?? estimateCacheValueSizeBytes(value);
    const expiresAtMs =
      ttlMs === undefined ? undefined : nowMs + Math.max(0, ttlMs);

    removeEntry(state, storageKey);

    state.entries.set(storageKey, {
      value: cloneCacheValue(value),
      expiresAtMs,
      sizeBytes,
      tags,
      namespace,
    });
    state.approximateBytes += sizeBytes;

    for (const tag of tags) {
      let keys = state.tagIndex.get(tag);
      if (keys === undefined) {
        keys = new Set();
        state.tagIndex.set(tag, keys);
      }
      keys.add(storageKey);
    }

    evictWhileOverLimit(state);
  }

  const provider: CacheProvider = {
    name: options.name ?? 'in-memory-cache',
    version: '0.1.0',
    kind: 'cache',
    execution: 'local',
    capabilities,
    cacheLimits,

    async get(key, options, ctx) {
      const namespace = resolveCacheNamespace(options);
      assertCacheNamespaceCapability(provider, namespace);
      const state = getWorkspace(ctx);
      const storageKey = storageKeyFromParts(ctx, namespace, key);
      return readEntry(state, storageKey, Date.now());
    },

    async set(key, value, options, ctx) {
      const namespace = resolveCacheNamespace(options);
      assertCacheNamespaceCapability(provider, namespace);
      assertCacheTtlCapability(provider, options?.ttlMs);
      const state = getWorkspace(ctx);
      const storageKey = storageKeyFromParts(ctx, namespace, key);
      writeEntry(state, storageKey, namespace, value, options, Date.now());
    },

    async getMany(keys, options, ctx) {
      const results: (CacheValue | undefined)[] = [];
      for (const key of keys) {
        results.push(await provider.get(key, options, ctx));
      }
      return results;
    },

    async setMany(entries, ctx) {
      for (const entry of entries) {
        await provider.set(entry.key, entry.value, entry.options, ctx);
      }
    },

    async delete(keys, options, ctx) {
      const namespace = resolveCacheNamespace(options);
      assertCacheNamespaceCapability(provider, namespace);
      const state = getWorkspace(ctx);
      for (const key of keys) {
        const storageKey = storageKeyFromParts(ctx, namespace, key);
        removeEntry(state, storageKey);
      }
    },

    async invalidateByTags(tags, options, ctx) {
      const namespaceFilter = options?.namespace;
      if (namespaceFilter !== undefined) {
        assertCacheNamespaceCapability(provider, namespaceFilter);
      }
      const state = getWorkspace(ctx);
      const keysToRemove = new Set<string>();
      for (const tag of tags) {
        const indexed = state.tagIndex.get(tag);
        if (indexed === undefined) {
          continue;
        }
        for (const storageKey of indexed) {
          if (namespaceFilter !== undefined) {
            const entry = state.entries.get(storageKey);
            if (entry === undefined || entry.namespace !== namespaceFilter) {
              continue;
            }
          }
          keysToRemove.add(storageKey);
        }
      }
      for (const storageKey of keysToRemove) {
        removeEntry(state, storageKey);
      }
    },
  };

  return provider;
}
