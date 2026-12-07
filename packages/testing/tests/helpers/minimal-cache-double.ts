import {
  assertCacheNamespaceCapability,
  assertCacheTtlCapability,
  buildCacheStorageKey,
  estimateCacheValueSizeBytes,
  resolveCacheNamespace,
  type CacheDeleteOptions,
  type CacheInvalidateByTagsOptions,
  type CacheKey,
  type CacheProvider,
  type CacheSetManyEntry,
  type CacheValue,
  type ProcessingContext,
} from '@knowledge-graph/contracts';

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

function workspaceKey(ctx: ProcessingContext): string {
  return ctx.workspace.root;
}

function cloneCacheValue(value: CacheValue): CacheValue {
  return structuredClone(value);
}

function isExpired(entry: StoredCacheEntry, nowMs: number): boolean {
  return entry.expiresAtMs !== undefined && entry.expiresAtMs <= nowMs;
}

/**
 * Doble mínimo de {@link CacheProvider} para smoke tests de conformidad en este paquete.
 */
export function createMinimalCacheDouble(): CacheProvider {
  const workspaces = new Map<string, WorkspaceCacheState>();

  function getWorkspace(ctx: ProcessingContext): WorkspaceCacheState {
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
      keys?.delete(storageKey);
      if (keys?.size === 0) {
        state.tagIndex.delete(tag);
      }
    }
  }

  const provider: CacheProvider = {
    name: 'minimal-cache-double',
    version: '0.0.1',
    kind: 'cache',
    execution: 'local',
    capabilities: ['ttl', 'namespaces'],

    async get(key, options, ctx) {
      const namespace = resolveCacheNamespace(options);
      assertCacheNamespaceCapability(provider, namespace);
      const storageKey = buildCacheStorageKey(ctx, namespace, key);
      const entry = getWorkspace(ctx).entries.get(storageKey);
      if (entry === undefined || isExpired(entry, Date.now())) {
        removeEntry(getWorkspace(ctx), storageKey);
        return undefined;
      }
      return cloneCacheValue(entry.value);
    },

    async set(key, value, options, ctx) {
      const namespace = resolveCacheNamespace(options);
      assertCacheNamespaceCapability(provider, namespace);
      assertCacheTtlCapability(provider, options?.ttlMs);
      const state = getWorkspace(ctx);
      const storageKey = buildCacheStorageKey(ctx, namespace, key);
      const ttlMs = options?.ttlMs;
      const tags = options?.tags ?? [];
      const sizeBytes =
        options?.approximateSizeBytes ?? estimateCacheValueSizeBytes(value);
      removeEntry(state, storageKey);
      state.entries.set(storageKey, {
        value: cloneCacheValue(value),
        expiresAtMs:
          ttlMs === undefined ? undefined : Date.now() + Math.max(0, ttlMs),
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
    },

    async getMany(keys, options, ctx) {
      const out: (CacheValue | undefined)[] = [];
      for (const key of keys) {
        out.push(await provider.get(key, options, ctx));
      }
      return out;
    },

    async setMany(entries: readonly CacheSetManyEntry[], ctx) {
      for (const entry of entries) {
        await provider.set(entry.key, entry.value, entry.options, ctx);
      }
    },

    async delete(
      keys: readonly CacheKey[],
      options: CacheDeleteOptions | undefined,
      ctx,
    ) {
      const namespace = resolveCacheNamespace(options);
      assertCacheNamespaceCapability(provider, namespace);
      const state = getWorkspace(ctx);
      for (const key of keys) {
        removeEntry(state, buildCacheStorageKey(ctx, namespace, key));
      }
    },

    async invalidateByTags(
      tags: readonly string[],
      options: CacheInvalidateByTagsOptions | undefined,
      ctx,
    ) {
      const namespaceFilter = options?.namespace;
      if (namespaceFilter !== undefined) {
        assertCacheNamespaceCapability(provider, namespaceFilter);
      }
      const state = getWorkspace(ctx);
      const toRemove = new Set<string>();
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
          toRemove.add(storageKey);
        }
      }
      for (const storageKey of toRemove) {
        removeEntry(state, storageKey);
      }
    },
  };

  return provider;
}
