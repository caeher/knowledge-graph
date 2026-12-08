import {
  deriveEmbeddingCollectionName,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
  type EmbeddingProvider,
  type GraphStorageProvider,
  type ProcessingContext,
  type VectorStorageProvider,
  type VectorStoredRecord,
} from '@caeher/knowledge-graph-contracts';
import { sha256Hex, type GraphNode } from '@caeher/knowledge-graph-graph-model';

import {
  DEFAULT_NODE_VECTOR_COLLECTIONS,
  deleteVectorsForNodeIds,
} from '../manual-graph/vector-cleanup.js';
import { optionalProvider } from '../optional-provider.js';
import {
  indexVectorItems,
  listIndexedVectorCollections,
  type VectorIndexServiceDeps,
} from '../vectors/vector-index-service.js';
import type { VectorIndexItem } from '../vectors/vector-index-types.js';
import { clearPendingVectors, loadVectorJournal } from './vector-journal.js';

const PAGE_SIZE = 256;

export interface GraphConsistencyOptions {
  readonly signal?: AbortSignal | undefined;
}

export interface SurplusVector {
  readonly collection: string;
  readonly id: string;
}

export interface GraphVerifyReport {
  /** `true` si no falta, sobra ni está desfasado ningún vector. */
  readonly ok: boolean;
  /** Colección activa; `undefined` si el grafo no tiene índice vectorial. */
  readonly collection: string | undefined;
  readonly checkedNodes: number;
  /** Chunks del grafo sin vector. */
  readonly missing: readonly string[];
  /** Chunks cuyo vector se calculó con otro texto. */
  readonly stale: readonly string[];
  /** Vectores cuyo nodo ya no existe. */
  readonly surplus: readonly SurplusVector[];
  /** Operaciones anotadas que aún no se han confirmado. */
  readonly pending: number | 'all';
}

export interface GraphRepairReport {
  readonly indexed: number;
  readonly deleted: number;
  /** Llamadas al modelo: cero si los embeddings seguían en la caché. */
  readonly embeddingCalls: number;
}

export interface VectorConsistencyDeps {
  readonly storage: GraphStorageProvider;
  readonly index: VectorIndexServiceDeps;
  /** Colecciones adicionales declaradas en `pipeline.vectorCollections`. */
  readonly vectorCollections: readonly string[];
}

function batches<T>(items: readonly T[]): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += PAGE_SIZE) {
    result.push(items.slice(index, index + PAGE_SIZE));
  }
  return result;
}

/** Un chunk huérfano conservado por la política no forma parte del índice. */
function isIndexedChunk(node: GraphNode): boolean {
  return (
    node.type === 'chunk' &&
    node.content !== undefined &&
    node.provenance.length > 0
  );
}

function toIndexItem(node: GraphNode): VectorIndexItem {
  const documentId = node.provenance.find(
    (item) => item.documentId !== undefined,
  )?.documentId;
  return {
    id: node.id,
    text: node.content ?? '',
    nodeKind: 'chunk',
    ...(documentId === undefined ? {} : { documentId }),
  };
}

function providersOf(deps: VectorConsistencyDeps) {
  return {
    embedding: optionalProvider<EmbeddingProvider>(
      deps.index.registry,
      'embedding',
    ),
    vectors: optionalProvider<VectorStorageProvider>(
      deps.index.registry,
      'vector-storage',
    ),
  };
}

async function nodeCollections(
  deps: VectorConsistencyDeps,
  ctx: ProcessingContext,
): Promise<readonly string[]> {
  return [
    ...new Set([
      ...DEFAULT_NODE_VECTOR_COLLECTIONS,
      ...deps.vectorCollections,
      ...(await listIndexedVectorCollections(deps.index, ctx)),
    ]),
  ];
}

async function ifCollectionExists<T>(
  load: () => Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof KnowledgeGraphNotFoundError) {
      return fallback;
    }
    throw error;
  }
}

async function findSurplus(
  deps: VectorConsistencyDeps,
  vectors: VectorStorageProvider,
  collection: string,
  ctx: ProcessingContext,
): Promise<SurplusVector[]> {
  const surplus: SurplusVector[] = [];
  let cursor: string | undefined;
  do {
    ctx.signal.throwIfAborted();
    const query = {
      limit: PAGE_SIZE,
      ...(cursor === undefined ? {} : { cursor }),
    };
    const page = await ifCollectionExists(
      () => vectors.list(collection, query, ctx),
      { items: [] },
    );
    const nodes = await deps.storage.getNodes(
      page.items.map((item) => item.id),
      ctx,
    );
    for (const [index, item] of page.items.entries()) {
      const node = nodes[index];
      if (
        node === undefined ||
        (node.type === 'chunk' && node.provenance.length === 0)
      ) {
        surplus.push({ collection, id: item.id });
      }
    }
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return surplus;
}

/** Compara el grafo con el almacenamiento vectorial sin modificar ninguno. */
export async function verifyVectors(
  deps: VectorConsistencyDeps,
  ctx: ProcessingContext,
): Promise<GraphVerifyReport> {
  const { embedding, vectors } = providersOf(deps);
  const journal = await loadVectorJournal(deps.storage, ctx);
  const [active] = await listIndexedVectorCollections(deps.index, ctx);
  const collection =
    active ??
    (embedding === undefined
      ? undefined
      : deriveEmbeddingCollectionName(embedding.embeddingVectorSpace));
  const missing: string[] = [];
  const stale: string[] = [];
  const surplus: SurplusVector[] = [];
  let checkedNodes = 0;

  if (vectors !== undefined && collection !== undefined) {
    const check = async (nodes: readonly GraphNode[]): Promise<void> => {
      if (nodes.length === 0) {
        return;
      }
      ctx.signal.throwIfAborted();
      checkedNodes += nodes.length;
      const stored = await ifCollectionExists<
        readonly (VectorStoredRecord | undefined)[]
      >(
        () =>
          vectors.get(
            collection,
            nodes.map((node) => node.id),
            ctx,
          ),
        [],
      );
      for (const [index, node] of nodes.entries()) {
        const record = stored[index];
        if (record === undefined) {
          missing.push(node.id);
          continue;
        }
        const hash = record.metadata['contentHash'];
        if (
          typeof hash === 'string' &&
          hash !== (await sha256Hex(node.content ?? ''))
        ) {
          stale.push(node.id);
        }
      }
    };
    let batch: GraphNode[] = [];
    for await (const node of deps.storage.iterateNodes(
      { types: ['chunk'], limit: PAGE_SIZE },
      ctx,
    )) {
      if (isIndexedChunk(node)) {
        batch.push(node);
      }
      if (batch.length === PAGE_SIZE) {
        await check(batch);
        batch = [];
      }
    }
    await check(batch);
  }
  if (vectors !== undefined) {
    const collections = new Set(await nodeCollections(deps, ctx));
    if (collection !== undefined) {
      collections.add(collection);
    }
    for (const name of collections) {
      surplus.push(...(await findSurplus(deps, vectors, name, ctx)));
    }
  }
  return {
    ok: missing.length + stale.length + surplus.length === 0,
    collection,
    checkedNodes,
    missing,
    stale,
    surplus,
    pending: journal.pending === 'all' ? 'all' : journal.pending.length,
  };
}

/** Deja el índice vectorial como describe el grafo, sin leer los documentos. */
export async function repairVectors(
  deps: VectorConsistencyDeps,
  ctx: ProcessingContext,
): Promise<GraphRepairReport> {
  const report = await verifyVectors(deps, ctx);
  const { embedding, vectors } = providersOf(deps);
  const toIndex = [...report.missing, ...report.stale];
  if (toIndex.length > 0) {
    if (embedding === undefined) {
      throw new KnowledgeGraphConfigurationError(
        `${String(toIndex.length)} vectors are missing and no embedding provider is registered to regenerate them.`,
        { context: { kind: 'embedding', missing: toIndex.length } },
      );
    }
    const expected = deriveEmbeddingCollectionName(
      embedding.embeddingVectorSpace,
    );
    if (expected !== report.collection) {
      throw new KnowledgeGraphConfigurationError(
        `The active vector collection "${String(report.collection)}" was built with a different embedding model; use graph.vectors.reindex() instead of graph.repair().`,
        { context: { active: report.collection, expected } },
      );
    }
  }
  let embeddingCalls = 0;
  for (const ids of batches(toIndex)) {
    ctx.signal.throwIfAborted();
    const nodes = await deps.storage.getNodes(ids, ctx);
    const items = nodes
      .filter((node) => node !== undefined)
      .filter(isIndexedChunk)
      .map(toIndexItem);
    embeddingCalls += (await indexVectorItems(deps.index, items, ctx))
      .embeddingCalls;
  }
  for (const collection of new Set(
    report.surplus.map((item) => item.collection),
  )) {
    const ids = report.surplus
      .filter((item) => item.collection === collection)
      .map((item) => item.id);
    for (const batch of batches(ids)) {
      ctx.signal.throwIfAborted();
      await deleteVectorsForNodeIds(vectors, [collection], batch, ctx);
    }
  }
  await clearPendingVectors(deps.storage, 'all', ctx);
  return {
    indexed: toIndex.length,
    deleted: report.surplus.length,
    embeddingCalls,
  };
}

/** Revisa solo los ids anotados; es el reintento que acompaña a cada construcción. */
export async function settlePendingVectors(
  deps: VectorConsistencyDeps,
  ctx: ProcessingContext,
): Promise<void> {
  const { pending } = await loadVectorJournal(deps.storage, ctx);
  if (pending === 'all') {
    await repairVectors(deps, ctx);
    return;
  }
  if (pending.length === 0) {
    return;
  }
  const { embedding, vectors } = providersOf(deps);
  const collections = await nodeCollections(deps, ctx);
  for (const ids of batches(pending)) {
    ctx.signal.throwIfAborted();
    const nodes = await deps.storage.getNodes(ids, ctx);
    const toIndex = nodes
      .filter((node) => node !== undefined)
      .filter(isIndexedChunk);
    const toDelete = ids.filter((_, index) => {
      const node = nodes[index];
      return (
        node === undefined || (node.type === 'chunk' && !isIndexedChunk(node))
      );
    });
    await deleteVectorsForNodeIds(vectors, collections, toDelete, ctx);
    const canIndex = embedding !== undefined && vectors !== undefined;
    if (canIndex && toIndex.length > 0) {
      await indexVectorItems(deps.index, toIndex.map(toIndexItem), ctx);
    }
    const waiting = new Set(canIndex ? [] : toIndex.map((node) => node.id));
    await clearPendingVectors(
      deps.storage,
      ids.filter((id) => !waiting.has(id)),
      ctx,
    );
  }
}

/** Lo que no pueda resolverse ahora queda anotado para el siguiente intento. */
export async function trySettlePendingVectors(
  deps: VectorConsistencyDeps,
  ctx: ProcessingContext,
): Promise<void> {
  if (ctx.signal.aborted) {
    return;
  }
  try {
    await settlePendingVectors(deps, ctx);
  } catch (error) {
    ctx.logger.warn(
      'Vector storage is out of sync with the graph; pending operations were kept for graph.repair().',
      { error },
    );
  }
}
