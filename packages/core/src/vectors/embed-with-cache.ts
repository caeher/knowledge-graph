import {
  assertCapability,
  buildEmbeddingResultCacheKey,
  KnowledgeGraphProviderError,
  hashEmbeddingTextForCache,
  resolveEmbeddingProviderLimits,
  type CacheProvider,
  type EmbeddingInputItem,
  type EmbeddingEmbedResult,
  type EmbeddingProvider,
  type EmbeddingTextKind,
  type KnowledgeGraphLimits,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import type { ProviderExecutor } from '../provider-executor-types.js';

interface ResolvedEmbedRequest {
  readonly requestIndex: number;
  readonly text: string;
  readonly kind: EmbeddingTextKind;
  readonly cacheKey: string;
}

export interface EmbedTextsWithCacheResult {
  readonly vectors: readonly (readonly number[])[];
  readonly embeddingCalls: number;
  readonly cacheHits: number;
  readonly uniqueTextsEmbedded: number;
}

function sliceBatches<T>(items: readonly T[], batchSize: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += batchSize) {
    batches.push(items.slice(index, index + batchSize));
  }
  return batches;
}

// La caché solo ahorra llamadas: si falla, el vector se calcula igualmente.
async function readCachedVector(
  cache: CacheProvider | undefined,
  key: string,
  ctx: ProcessingContext,
): Promise<readonly number[] | undefined> {
  try {
    const cached = await cache?.get(
      key,
      { namespace: 'embedding-results' },
      ctx,
    );
    return Array.isArray(cached) &&
      cached.every((value) => typeof value === 'number')
      ? (cached as readonly number[])
      : undefined;
  } catch (error) {
    ctx.logger.warn('Failed to read an embedding from cache.', { error });
    return undefined;
  }
}

async function writeCachedVector(
  cache: CacheProvider | undefined,
  key: string,
  vector: readonly number[],
  ctx: ProcessingContext,
): Promise<void> {
  try {
    await cache?.set(
      key,
      [...vector],
      { namespace: 'embedding-results', tags: ['kind:embedding'] },
      ctx,
    );
  } catch (error) {
    ctx.logger.warn('Failed to write an embedding to cache.', { error });
  }
}

export async function embedTextsWithCache(
  embedding: EmbeddingProvider,
  texts: readonly { readonly text: string; readonly kind: EmbeddingTextKind }[],
  ctx: ProcessingContext,
  deps: {
    readonly cache: CacheProvider | undefined;
    readonly executor: ProviderExecutor;
    readonly limits: KnowledgeGraphLimits;
  },
): Promise<EmbedTextsWithCacheResult> {
  assertCapability(embedding, 'batch');
  const model = embedding.defaultModel ?? embedding.embeddingVectorSpace.model;
  const { maxBatchSize } = resolveEmbeddingProviderLimits(
    embedding,
    deps.limits.maxBatchItems,
  );

  const vectors: (readonly number[] | undefined)[] = Array.from(
    { length: texts.length },
    () => undefined,
  );
  let cacheHits = 0;
  const misses: ResolvedEmbedRequest[] = [];

  for (let index = 0; index < texts.length; index += 1) {
    const entry = texts[index]!;
    const textHash = await hashEmbeddingTextForCache(entry.text);
    const cacheKey = await buildEmbeddingResultCacheKey({
      providerName: embedding.name,
      providerVersion: embedding.version,
      model,
      dimensions: embedding.embeddingVectorSpace.dimensions,
      normalization: embedding.embeddingVectorSpace.normalization,
      textKind: entry.kind,
      textContentHash: textHash,
    });

    let vector: readonly number[] | undefined;
    const cached = await readCachedVector(deps.cache, cacheKey, ctx);
    if (cached?.length === embedding.embeddingVectorSpace.dimensions) {
      vector = cached;
      cacheHits += 1;
    }

    if (vector !== undefined) {
      vectors[index] = vector;
      continue;
    }

    misses.push({
      requestIndex: index,
      text: entry.text,
      kind: entry.kind,
      cacheKey,
    });
  }

  const uniqueByKey = new Map<string, ResolvedEmbedRequest>();
  for (const miss of misses) {
    const dedupeKey = `${miss.kind}\0${miss.text}`;
    if (!uniqueByKey.has(dedupeKey)) {
      uniqueByKey.set(dedupeKey, miss);
    }
  }

  const uniqueMisses = [...uniqueByKey.values()];
  const embeddedByKey = new Map<string, readonly number[]>();
  let embeddingCalls = 0;

  for (const batch of sliceBatches(uniqueMisses, maxBatchSize)) {
    const items: EmbeddingInputItem[] = batch.map((entry) => ({
      text: entry.text,
      kind: entry.kind,
    }));
    const batchResult = await deps.executor.execute<EmbeddingEmbedResult>(
      embedding,
      (signal) => embedding.embed({ items, model }, ctx, { signal }),
      { signal: ctx.signal, limits: { maxBatchSize } },
    );
    embeddingCalls += 1;
    if (batchResult.vectors.length !== batch.length) {
      throw new KnowledgeGraphProviderError(
        `Embedding provider returned ${String(batchResult.vectors.length)} vectors for ${String(batch.length)} items.`,
      );
    }
    for (let index = 0; index < batch.length; index += 1) {
      const request = batch[index]!;
      const vector = batchResult.vectors[index]!;
      const dedupeKey = `${request.kind}\0${request.text}`;
      embeddedByKey.set(dedupeKey, vector);
      await writeCachedVector(deps.cache, request.cacheKey, vector, ctx);
    }
  }

  for (const miss of misses) {
    const dedupeKey = `${miss.kind}\0${miss.text}`;
    const vector = embeddedByKey.get(dedupeKey);
    if (vector === undefined) {
      throw new KnowledgeGraphProviderError(
        'Missing embedding vector for deduplicated text.',
      );
    }
    vectors[miss.requestIndex] = vector;
  }

  return {
    vectors: vectors as readonly (readonly number[])[],
    embeddingCalls,
    cacheHits,
    uniqueTextsEmbedded: uniqueMisses.length,
  };
}
