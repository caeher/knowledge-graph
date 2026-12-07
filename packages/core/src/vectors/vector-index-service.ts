import {
  deriveEmbeddingCollectionName,
  deriveEmbeddingReindexStagingCollectionName,
  toVectorCollectionVectorSpace,
  type CacheProvider,
  type EmbeddingProvider,
  type KnowledgeGraphLimits,
  type ProcessingContext,
  type VectorCollectionSpec,
  type VectorRecord,
  type VectorStorageProvider,
} from '@knowledge-graph/contracts';
import { createExecutionId } from '../execution-id.js';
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
  await vectorStorage.dropCollection(stagingCollection, ctx);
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

function pendingIsProcessed(
  pending: VectorIndexWorkspaceState['pendingReindex'],
  id: string,
): boolean {
  return pending?.processedIds.includes(id) === true;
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
): Promise<void> {
  const records: VectorRecord[] = items.map((item, index) => ({
    id: item.id,
    vector: vectors[index] ?? [],
    metadata: {
      workspaceRoot: ctx.workspace.root,
      nodeKind: item.nodeKind,
      nodeId: item.id,
      ...(item.documentId !== undefined ? { documentId: item.documentId } : {}),
    },
  }));
  await vectorStorage.upsert(collection, records, ctx);
}

export async function resolveVectorSearchCollection(
  deps: VectorIndexServiceDeps,
  ctx: ProcessingContext,
): Promise<string> {
  const state = await loadVectorIndexWorkspaceState(
    tryCache(deps.registry),
    ctx,
  );
  if (state === undefined) {
    throw new Error(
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
  const vectorStorage = tryVectorStorage(deps.registry);
  if (vectorStorage === undefined) {
    throw new Error('No vector-storage provider registered.');
  }

  const cache = tryCache(deps.registry);
  const targetCollection =
    options?.collection ??
    deriveEmbeddingCollectionName(embedding.embeddingVectorSpace);
  await ensureCollection(vectorStorage, targetCollection, embedding, ctx);

  const embedResult = await embedTextsWithCache(
    embedding,
    items.map((item) => ({ text: item.text, kind: 'document' as const })),
    ctx,
    { cache, executor: deps.executor, limits: deps.limits },
  );

  await upsertIndexedVectors(
    vectorStorage,
    targetCollection,
    items,
    embedResult.vectors,
    ctx,
  );

  const vectorSpace = toVectorCollectionVectorSpace(
    embedding.embeddingVectorSpace,
    'cosine',
  );
  await saveVectorIndexWorkspaceState(cache, ctx, {
    activeCollection: targetCollection,
    activeVectorSpace: vectorSpace,
  });

  return {
    collection: targetCollection,
    indexed: items.length,
    embeddingCalls: embedResult.embeddingCalls,
    cacheHits: embedResult.cacheHits,
    uniqueTextsEmbedded: embedResult.uniqueTextsEmbedded,
  };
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
  const vectorStorage = tryVectorStorage(deps.registry);
  if (vectorStorage === undefined) {
    throw new Error('No vector-storage provider registered.');
  }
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
  const state =
    (await loadVectorIndexWorkspaceState(cache, ctx)) ?? defaultState;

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
    pending.targetVectorSpace.model !== embedding.embeddingVectorSpace.model
  ) {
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
      totalItems: options.items.length,
    };
    await ensureCollection(vectorStorage, stagingCollection, embedding, ctx);
    await saveVectorIndexWorkspaceState(cache, ctx, {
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

  const pendingItems = options.items.filter(
    (item) => !pendingIsProcessed(pending, item.id),
  );

  let embeddingCalls = 0;
  let cacheHits = 0;
  let uniqueTextsEmbedded = 0;
  let indexed = 0;
  let processedIds = [...pending!.processedIds];

  for (const batch of sliceBatches(pendingItems, REINDEX_CHECKPOINT_BATCH)) {
    const embedResult = await embedTextsWithCache(
      embedding,
      batch.map((item) => ({ text: item.text, kind: 'document' as const })),
      { ...ctx, signal: options.signal ?? ctx.signal },
      { cache, executor: deps.executor, limits: deps.limits },
    );
    embeddingCalls += embedResult.embeddingCalls;
    cacheHits += embedResult.cacheHits;
    uniqueTextsEmbedded += embedResult.uniqueTextsEmbedded;

    await upsertIndexedVectors(
      vectorStorage,
      pending!.stagingCollection,
      batch,
      embedResult.vectors,
      ctx,
    );
    indexed += batch.length;
    processedIds = [
      ...new Set([...processedIds, ...batch.map((item) => item.id)]),
    ];
    if (processedIds.length < pending!.totalItems) {
      await saveVectorIndexWorkspaceState(cache, ctx, {
        ...state,
        pendingReindex: {
          ...pending!,
          processedIds,
        },
      });
    }
  }

  const completed = processedIds.length >= pending!.totalItems;
  if (!completed) {
    return {
      reindexId: pending!.reindexId,
      resumed,
      previousCollection,
      stagingCollection: pending!.stagingCollection,
      collection: state.activeCollection,
      indexed,
      embeddingCalls,
      cacheHits,
      uniqueTextsEmbedded,
    };
  }

  await promoteStagingCollection(
    vectorStorage,
    pending!.stagingCollection,
    targetCollection,
    embedding,
    ctx,
  );

  if (
    state.activeCollection !== targetCollection &&
    state.activeCollection !== pending!.stagingCollection
  ) {
    await vectorStorage.dropCollection(state.activeCollection, ctx);
  }

  await saveVectorIndexWorkspaceState(cache, ctx, {
    activeCollection: targetCollection,
    activeVectorSpace: pending!.targetVectorSpace,
  });

  return {
    reindexId: pending!.reindexId,
    resumed,
    previousCollection: state.activeCollection,
    stagingCollection: pending!.stagingCollection,
    collection: targetCollection,
    indexed,
    embeddingCalls,
    cacheHits,
    uniqueTextsEmbedded,
  };
}
