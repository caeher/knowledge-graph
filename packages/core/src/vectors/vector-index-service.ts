import {
  deriveEmbeddingCollectionName,
  deriveEmbeddingReindexStagingCollectionName,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
  toVectorCollectionVectorSpace,
  vectorCollectionSpacesCompatible,
  type CacheProvider,
  type EmbeddingProvider,
  type GraphStorageProvider,
  type KnowledgeGraphLimits,
  type ProcessingContext,
  type VectorCollectionSpec,
  type VectorRecord,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { sha256Hex } from '@caeher/knowledge-graph-graph-model';

import {
  loadVectorJournal,
  saveActiveVectorIndex,
} from '../consistency/vector-journal.js';
import { createExecutionId } from '../execution-id.js';
import { optionalProvider } from '../optional-provider.js';
import type { ProviderExecutor } from '../provider-executor-types.js';
import type { ProviderRegistry } from '../provider-registry-types.js';
import { embedTextsWithCache } from './embed-with-cache.js';
import {
  loadVectorIndexWorkspaceState,
  saveVectorIndexWorkspaceState,
} from './vector-index-state.js';
import type {
  EnsureActiveCollectionResult,
  VectorIndexItem,
  VectorIndexReport,
  VectorIndexWorkspaceState,
  VectorReindexOptions,
  VectorReindexReport,
} from './vector-index-types.js';

const REINDEX_CHECKPOINT_BATCH = 32;

function sliceBatches<T>(items: readonly T[], batchSize: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += batchSize) {
    batches.push(items.slice(index, index + batchSize));
  }
  return batches;
}

async function promoteStagingCollection(
  vectorStorage: VectorStorageProvider,
  stagingCollection: string,
  targetCollection: string,
  embedding: EmbeddingProvider,
  ctx: ProcessingContext,
): Promise<void> {
  await ensureCollection(vectorStorage, targetCollection, embedding, ctx);
  let cursor: string | undefined;
  for (;;) {
    const page = await vectorStorage.list(
      stagingCollection,
      { limit: 256, ...(cursor !== undefined ? { cursor } : {}) },
      ctx,
    );
    if (page.items.length > 0) {
      await vectorStorage.upsert(
        targetCollection,
        page.items.map((item) => ({
          id: item.id,
          vector: item.vector,
          metadata: item.metadata,
        })),
        ctx,
      );
    }
    if (page.nextCursor === undefined) {
      break;
    }
    cursor = page.nextCursor;
  }
}

export interface VectorIndexServiceDeps {
  readonly registry: ProviderRegistry;
  readonly executor: ProviderExecutor;
  readonly limits: KnowledgeGraphLimits;
}

function resolveEmbedding(
  registry: ProviderRegistry,
  name: string | undefined,
): EmbeddingProvider {
  if (name !== undefined) {
    return registry.get('embedding', name) as EmbeddingProvider;
  }
  return registry.get('embedding') as EmbeddingProvider;
}

function tryCache(registry: ProviderRegistry): CacheProvider | undefined {
  if (registry.list('cache').length === 0) {
    return undefined;
  }
  return registry.get('cache') as CacheProvider;
}

function tryVectorStorage(
  registry: ProviderRegistry,
): VectorStorageProvider | undefined {
  if (registry.list('vector-storage').length === 0) {
    return undefined;
  }
  return registry.get('vector-storage') as VectorStorageProvider;
}

function requireVectorStorage(
  registry: ProviderRegistry,
): VectorStorageProvider {
  const vectorStorage = tryVectorStorage(registry);
  if (vectorStorage === undefined) {
    throw new KnowledgeGraphConfigurationError(
      'No vector-storage provider registered.',
      { context: { kind: 'vector-storage' } },
    );
  }
  return vectorStorage;
}

/**
 * La colección activa se guarda en el grafo: la caché puede vaciarse o ser propia de otro
 * proceso. De la caché solo se toma el progreso de una reindexación.
 */
async function loadState(
  deps: VectorIndexServiceDeps,
  ctx: ProcessingContext,
): Promise<VectorIndexWorkspaceState | undefined> {
  const cached = await loadVectorIndexWorkspaceState(
    tryCache(deps.registry),
    ctx,
    deps.registry,
  );
  const storage = optionalProvider<GraphStorageProvider>(
    deps.registry,
    'graph-storage',
  );
  const active =
    storage === undefined
      ? undefined
      : (await loadVectorJournal(storage, ctx)).active;
  if (active === undefined) {
    return cached;
  }
  return {
    ...cached,
    activeCollection: active.collection,
    activeVectorSpace: active.vectorSpace,
  };
}

async function saveState(
  deps: VectorIndexServiceDeps,
  ctx: ProcessingContext,
  state: VectorIndexWorkspaceState,
): Promise<void> {
  const storage = optionalProvider<GraphStorageProvider>(
    deps.registry,
    'graph-storage',
  );
  if (storage !== undefined) {
    await saveActiveVectorIndex(
      storage,
      {
        collection: state.activeCollection,
        vectorSpace: state.activeVectorSpace,
      },
      ctx,
    );
  }
  await saveVectorIndexWorkspaceState(
    tryCache(deps.registry),
    ctx,
    state,
    deps.registry,
  );
}

/** Colecciones con vectores del índice: la activa y las de una reindexación. */
export async function listIndexedVectorCollections(
  deps: VectorIndexServiceDeps,
  ctx: ProcessingContext,
): Promise<readonly string[]> {
  const state = await loadState(deps, ctx);
  if (state === undefined) {
    return [];
  }
  const pending = state.pendingReindex;
  return pending === undefined
    ? [state.activeCollection]
    : [
        state.activeCollection,
        pending.stagingCollection,
        pending.targetCollection,
      ];
}

async function ensureCollection(
  vectorStorage: VectorStorageProvider,
  collectionName: string,
  embedding: EmbeddingProvider,
  ctx: ProcessingContext,
): Promise<EnsureActiveCollectionResult> {
  const vectorSpace = toVectorCollectionVectorSpace(
    embedding.embeddingVectorSpace,
    'cosine',
  );
  const spec: VectorCollectionSpec = {
    name: collectionName,
    vectorSpace,
  };
  await vectorStorage.ensureCollection(spec, ctx);
  return {
    collection: collectionName,
    vectorSpace,
    embeddingSpace: embedding.embeddingVectorSpace,
  };
}

async function upsertIndexedVectors(
  vectorStorage: VectorStorageProvider,
  collection: string,
  items: readonly VectorIndexItem[],
  vectors: readonly (readonly number[])[],
  ctx: ProcessingContext,
  hashes: readonly string[],
): Promise<void> {
  const records: VectorRecord[] = items.map((item, index) => ({
    id: item.id,
    vector: vectors[index] ?? [],
    metadata: {
      workspaceRoot: ctx.workspace.root,
      nodeKind: item.nodeKind,
      nodeId: item.id,
      ...(item.documentId === undefined ? {} : { documentId: item.documentId }),
      contentHash: hashes[index] ?? '',
    },
  }));
  await vectorStorage.upsert(collection, records, ctx);
}

export async function resolveVectorSearchCollection(
  deps: VectorIndexServiceDeps,
  ctx: ProcessingContext,
): Promise<string> {
  const state = await loadState(deps, ctx);
  if (state === undefined) {
    throw new KnowledgeGraphNotFoundError(
      'Vector index is not initialized for this workspace; run vector indexing first.',
    );
  }
  return state.activeCollection;
}

export async function indexVectorItems(
  deps: VectorIndexServiceDeps,
  items: readonly VectorIndexItem[],
  ctx: ProcessingContext,
  options?: {
    readonly collection?: string | undefined;
    readonly embeddingProviderName?: string | undefined;
  },
): Promise<VectorIndexReport> {
  const embedding = resolveEmbedding(
    deps.registry,
    options?.embeddingProviderName,
  );
  const vectorStorage = requireVectorStorage(deps.registry);

  const cache = tryCache(deps.registry);
  const targetCollection =
    options?.collection ??
    deriveEmbeddingCollectionName(embedding.embeddingVectorSpace);
  await ensureCollection(vectorStorage, targetCollection, embedding, ctx);

  const hashes = await Promise.all(items.map((item) => sha256Hex(item.text)));
  const existing =
    items.length === 0
      ? []
      : await vectorStorage.get(
          targetCollection,
          items.map((item) => item.id),
          ctx,
        );
  const pendingItems: VectorIndexItem[] = [];
  const pendingHashes: string[] = [];
  for (let index = 0; index < items.length; index += 1) {
    const stored = existing[index];
    const hash = hashes[index] ?? '';
    if (
      stored !== undefined &&
      stored.metadata['contentHash'] === hash &&
      stored.vector.length > 0
    ) {
      continue;
    }
    pendingItems.push(items[index]!);
    pendingHashes.push(hash);
  }

  let embeddingCalls = 0;
  let cacheHits = 0;
  let uniqueTextsEmbedded = 0;
  if (pendingItems.length > 0) {
    const embedResult = await embedTextsWithCache(
      embedding,
      pendingItems.map((item) => ({
        text: item.text,
        kind: 'document' as const,
      })),
      ctx,
      { cache, executor: deps.executor, limits: deps.limits },
    );
    embeddingCalls = embedResult.embeddingCalls;
    cacheHits = embedResult.cacheHits;
    uniqueTextsEmbedded = embedResult.uniqueTextsEmbedded;
    await upsertIndexedVectors(
      vectorStorage,
      targetCollection,
      pendingItems,
      embedResult.vectors,
      ctx,
      pendingHashes,
    );
  }

  const vectorSpace = toVectorCollectionVectorSpace(
    embedding.embeddingVectorSpace,
    'cosine',
  );
  // Con un índice activo, solo una reindexación completa puede sustituirlo.
  if ((await loadState(deps, ctx)) === undefined) {
    await saveState(deps, ctx, {
      activeCollection: targetCollection,
      activeVectorSpace: vectorSpace,
    });
  }

  return {
    collection: targetCollection,
    indexed: items.length,
    embeddingCalls,
    cacheHits,
    uniqueTextsEmbedded,
  };
}

/** Borra los vectores de chunks que el documento ya no tiene. */
export async function deleteStaleChunkVectors(
  deps: VectorIndexServiceDeps,
  collection: string,
  documentId: string,
  currentIds: ReadonlySet<string>,
  ctx: ProcessingContext,
): Promise<void> {
  const vectorStorage = requireVectorStorage(deps.registry);
  const stale: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await vectorStorage.list(
      collection,
      {
        limit: 256,
        filter: {
          op: 'eq',
          field: { path: 'documentId' },
          value: documentId,
        },
        ...(cursor === undefined ? {} : { cursor }),
      },
      ctx,
    );
    for (const item of page.items) {
      if (item.metadata['nodeKind'] === 'chunk' && !currentIds.has(item.id)) {
        stale.push(item.id);
      }
    }
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  if (stale.length > 0) {
    await vectorStorage.delete(collection, stale, ctx);
  }
}

export async function reindexVectorItems(
  deps: VectorIndexServiceDeps,
  options: VectorReindexOptions,
  ctx: ProcessingContext,
): Promise<VectorReindexReport> {
  const embedding = resolveEmbedding(
    deps.registry,
    options.embeddingProviderName,
  );
  const vectorStorage = requireVectorStorage(deps.registry);
  const cache = tryCache(deps.registry);
  const defaultState: VectorIndexWorkspaceState = {
    activeCollection: deriveEmbeddingCollectionName(
      embedding.embeddingVectorSpace,
    ),
    activeVectorSpace: toVectorCollectionVectorSpace(
      embedding.embeddingVectorSpace,
      'cosine',
    ),
  };
  const state = (await loadState(deps, ctx)) ?? defaultState;
  // Si un id se repite, prevalece su última aparición.
  const items = [
    ...new Map(options.items.map((item) => [item.id, item])).values(),
  ];

  const targetCollection = deriveEmbeddingCollectionName(
    embedding.embeddingVectorSpace,
  );
  const previousCollection = state.activeCollection;

  let pending = state.pendingReindex;
  let reindexId = pending?.reindexId;
  let resumed = false;
  if (
    pending === undefined ||
    pending.targetCollection !== targetCollection ||
    !vectorCollectionSpacesCompatible(
      pending.targetVectorSpace,
      toVectorCollectionVectorSpace(embedding.embeddingVectorSpace, 'cosine'),
    )
  ) {
    if (pending !== undefined) {
      await vectorStorage.dropCollection(pending.stagingCollection, ctx);
    }
    reindexId = createExecutionId('reindex');
    const stagingCollection = deriveEmbeddingReindexStagingCollectionName(
      targetCollection,
      reindexId,
    );
    pending = {
      reindexId,
      stagingCollection,
      targetCollection,
      targetVectorSpace: toVectorCollectionVectorSpace(
        embedding.embeddingVectorSpace,
        'cosine',
      ),
      processedIds: [],
      totalItems: items.length,
    };
    await ensureCollection(vectorStorage, stagingCollection, embedding, ctx);
    await saveState(deps, ctx, {
      ...state,
      pendingReindex: pending,
    });
  } else {
    resumed = true;
    reindexId = pending.reindexId;
    await ensureCollection(
      vectorStorage,
      pending.stagingCollection,
      embedding,
      ctx,
    );
  }

  const processedIds = new Set(pending.processedIds);
  const pendingItems = items.filter((item) => !processedIds.has(item.id));
  const signal = options.signal ?? ctx.signal;

  let embeddingCalls = 0;
  let cacheHits = 0;
  let uniqueTextsEmbedded = 0;
  let indexed = 0;

  for (const batch of sliceBatches(pendingItems, REINDEX_CHECKPOINT_BATCH)) {
    signal.throwIfAborted();
    const embedResult = await embedTextsWithCache(
      embedding,
      batch.map((item) => ({ text: item.text, kind: 'document' as const })),
      { ...ctx, signal },
      { cache, executor: deps.executor, limits: deps.limits },
    );
    embeddingCalls += embedResult.embeddingCalls;
    cacheHits += embedResult.cacheHits;
    uniqueTextsEmbedded += embedResult.uniqueTextsEmbedded;

    await upsertIndexedVectors(
      vectorStorage,
      pending.stagingCollection,
      batch,
      embedResult.vectors,
      ctx,
      await Promise.all(batch.map((item) => sha256Hex(item.text))),
    );
    indexed += batch.length;
    for (const item of batch) {
      processedIds.add(item.id);
    }
    await saveState(deps, ctx, {
      ...state,
      pendingReindex: {
        ...pending,
        totalItems: items.length,
        processedIds: [...processedIds],
      },
    });
  }

  await promoteStagingCollection(
    vectorStorage,
    pending.stagingCollection,
    targetCollection,
    embedding,
    ctx,
  );

  // El estado cambia antes de borrar: nunca apunta a una colección eliminada.
  await saveState(deps, ctx, {
    activeCollection: targetCollection,
    activeVectorSpace: pending.targetVectorSpace,
  });
  await vectorStorage.dropCollection(pending.stagingCollection, ctx);
  if (
    previousCollection !== targetCollection &&
    previousCollection !== pending.stagingCollection
  ) {
    await vectorStorage.dropCollection(previousCollection, ctx);
  }

  return {
    reindexId: pending.reindexId,
    resumed,
    previousCollection,
    stagingCollection: pending.stagingCollection,
    collection: targetCollection,
    indexed,
    embeddingCalls,
    cacheHits,
    uniqueTextsEmbedded,
  };
}
