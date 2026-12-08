import {
  assertVectorCollectionSpacesCompatible,
  assertVectorDimensions,
  assertVectorStorageFilterSupported,
  assertVectorStorageMetricSupported,
  compareIds,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
  KnowledgeGraphProviderError,
  normalizeVector,
  type ProcessingContext,
  type SecretRef,
  type VectorCollectionSpec,
  type VectorCollectionVectorSpace,
  type VectorDistanceMetric,
  type VectorFilter,
  type VectorStorageProvider,
  type VectorStoredRecord,
} from '@caeher/knowledge-graph-contracts';
import {
  sha256Hex,
  type JsonObject,
} from '@caeher/knowledge-graph-graph-model';

import {
  compileVectorFilter,
  FACETS_FIELD,
  numberField,
  type QdrantCondition,
  type QdrantFilter,
} from './compile-filter.js';
import { buildFacets } from './facets.js';
import { toPointId } from './point-id.js';
import { createRestClient, type FetchLike } from './rest-client.js';
import { throwIfAborted } from './throw-if-aborted.js';

export interface QdrantStorageOptions {
  readonly url: string;
  readonly apiKey?: SecretRef | undefined;
  readonly name?: string | undefined;
  /** Prefijo de las colecciones creadas. Por defecto, `kg`. */
  readonly prefix?: string | undefined;
  /**
   * `payload` comparte la colección entre espacios de trabajo y los separa con un campo
   * indexado; `collection` crea una por espacio. Por defecto, `payload`.
   */
  readonly workspaceIsolation?: 'payload' | 'collection' | undefined;
  /**
   * Espera a que las escrituras sean visibles. Con `false`, el provider no declara
   * `strong-consistency`. Por defecto, `true`.
   */
  readonly waitForWrites?: boolean | undefined;
  readonly batchSize?: number | undefined;
  /** Rutas de metadatos numéricas con índice propio para filtrar por rango. */
  readonly numericFields?: readonly string[] | undefined;
  /** Busca sin usar el índice HNSW. */
  readonly exact?: boolean | undefined;
  /** Candidatos que explora el índice en cada búsqueda. */
  readonly hnswEf?: number | undefined;
  readonly fetch?: FetchLike | undefined;
}

interface QdrantPoint {
  readonly id: string;
  readonly score?: number;
  readonly vector?: readonly number[];
  readonly payload?: {
    readonly id: string;
    readonly metadata: JsonObject;
  };
}

interface QdrantScroll<T> {
  readonly result: {
    readonly points: readonly T[];
    readonly next_page_offset?: string | null;
  };
}

interface CatalogEntry {
  readonly workspace: string;
  readonly name: string;
  readonly physical: string;
  readonly vectorSpace: VectorCollectionVectorSpace;
}

const DISTANCES: Readonly<Record<VectorDistanceMetric, string>> = {
  cosine: 'Cosine',
  dot: 'Dot',
  euclidean: 'Euclid',
};
const MAX_DIMENSIONS = 65_536;
const WORKSPACE_FIELD = 'workspace';
const RETURNED_FIELDS = ['id', 'metadata'];

function toScore(metric: VectorDistanceMetric, score: number): number {
  switch (metric) {
    case 'cosine':
      return Math.max(-1, Math.min(1, score));
    case 'dot':
      return score;
    case 'euclidean':
      return 1 / (1 + score);
    default: {
      const _exhaustive: never = metric;
      return _exhaustive;
    }
  }
}

function toStored(point: QdrantPoint): VectorStoredRecord {
  return {
    id: point.payload!.id,
    vector: point.vector ?? [],
    metadata: point.payload!.metadata,
  };
}

/** Almacenamiento vectorial en Qdrant mediante su API REST. */
export function createQdrantStorage(
  options: QdrantStorageOptions,
): VectorStorageProvider {
  const prefix = options.prefix ?? 'kg';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(prefix)) {
    throw new KnowledgeGraphConfigurationError(
      'Qdrant prefix must contain only letters, digits, "_" or "-" (max 64 characters).',
      { context: { prefix } },
    );
  }
  const batchSize = options.batchSize ?? 200;
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new KnowledgeGraphConfigurationError(
      'Qdrant batchSize must be a positive integer.',
      { context: { batchSize } },
    );
  }
  const isolation = options.workspaceIsolation ?? 'payload';
  const wait = options.waitForWrites ?? true;
  const writeQuery = `?wait=${String(wait)}`;
  const catalog = `${prefix}_catalog`;
  const request = createRestClient({
    service: 'Qdrant',
    url: options.url,
    apiKey: options.apiKey,
    authHeaders: (apiKey) => ({ 'api-key': apiKey }),
    fetch: options.fetch,
  });
  const entries = new Map<string, CatalogEntry>();
  let catalogReady: Promise<void> | undefined;

  const entryKey = (workspace: string, name: string) =>
    JSON.stringify([workspace, name]);

  /** Crea una colección; que ya exista no es un error. */
  async function createPhysical(
    name: string,
    size: number,
    distance: string,
    signal?: AbortSignal,
  ): Promise<void> {
    try {
      await request({
        method: 'PUT',
        path: `/collections/${name}`,
        body: { vectors: { size, distance } },
        signal,
      });
    } catch (error) {
      if (
        !(error instanceof KnowledgeGraphProviderError) ||
        error.context?.['httpStatus'] !== 409
      ) {
        throw error;
      }
    }
  }

  async function createIndex(
    collection: string,
    field: string,
    schema: unknown,
    signal?: AbortSignal,
  ): Promise<void> {
    await request({
      method: 'PUT',
      path: `/collections/${collection}/index?wait=true`,
      body: { field_name: field, field_schema: schema },
      signal,
    });
  }

  async function ensureCatalog(): Promise<void> {
    catalogReady ??= (async () => {
      await createPhysical(catalog, 1, 'Dot');
      await createIndex(catalog, WORKSPACE_FIELD, 'keyword');
    })();
    try {
      await catalogReady;
    } catch (error) {
      catalogReady = undefined;
      throw error;
    }
  }

  async function readEntry(
    name: string,
    ctx: ProcessingContext,
  ): Promise<CatalogEntry | undefined> {
    const { result } = await request<{
      result: readonly { payload: CatalogEntry }[];
    }>({
      method: 'POST',
      path: `/collections/${catalog}/points`,
      body: {
        ids: [await toPointId(ctx.workspace.root, name)],
        with_payload: true,
      },
      signal: ctx.signal,
    });
    return result[0]?.payload;
  }

  /** Ejecuta con la colección en caché y la relee si otro proceso la eliminó. */
  async function withCollection<T>(
    name: string,
    ctx: ProcessingContext,
    run: (entry: CatalogEntry) => Promise<T>,
  ): Promise<T> {
    throwIfAborted(ctx.signal);
    await ensureCatalog();
    const key = entryKey(ctx.workspace.root, name);
    for (let attempt = 0; ; attempt += 1) {
      const entry = entries.get(key) ?? (await readEntry(name, ctx));
      if (entry === undefined) {
        throw new KnowledgeGraphNotFoundError(
          `Vector collection "${name}" does not exist in workspace "${ctx.workspace.root}".`,
          { context: { collection: name } },
        );
      }
      entries.set(key, entry);
      try {
        return await run(entry);
      } catch (error) {
        if (attempt > 0 || !(error instanceof KnowledgeGraphNotFoundError)) {
          throw error;
        }
        entries.delete(key);
      }
    }
  }

  async function scopedFilter(
    ctx: ProcessingContext,
    filter?: VectorFilter,
  ): Promise<QdrantFilter> {
    const must: QdrantCondition[] = [
      { key: WORKSPACE_FIELD, match: { value: ctx.workspace.root } },
    ];
    if (filter !== undefined) {
      must.push(await compileVectorFilter(filter));
    }
    return { must };
  }

  async function deletePoints(
    collection: string,
    selector:
      | { readonly points: readonly string[] }
      | { readonly filter: QdrantFilter },
    signal: AbortSignal,
    query = writeQuery,
  ): Promise<void> {
    await request({
      method: 'POST',
      path: `/collections/${collection}/points/delete${query}`,
      body: selector,
      signal,
    });
  }

  const provider: VectorStorageProvider = {
    name: options.name ?? 'qdrant-storage',
    version: '0.0.0',
    kind: 'vector-storage',
    execution: 'remote',
    capabilities: [
      options.exact === true ? 'exact-search' : 'approximate-search',
      'pre-filter',
      ...(wait ? (['strong-consistency'] as const) : []),
    ],
    vectorStorageLimits: {
      maxDimensions: MAX_DIMENSIONS,
      supportedMetrics: ['cosine', 'dot', 'euclidean'],
      supportedFilterOperators: [
        'eq',
        'ne',
        'in',
        'gt',
        'gte',
        'lt',
        'lte',
        'exists',
      ],
    },

    async initialize() {
      await ensureCatalog();
    },

    async healthCheck() {
      try {
        await request({ method: 'GET', path: '/collections' });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        };
      }
    },

    async ensureCollection({ name, vectorSpace }, ctx) {
      throwIfAborted(ctx.signal);
      assertVectorStorageMetricSupported(provider, vectorSpace.metric);
      const { model, dimensions, metric, normalization } = vectorSpace;
      if (
        !Number.isInteger(dimensions) ||
        dimensions < 1 ||
        dimensions > MAX_DIMENSIONS
      ) {
        throw new KnowledgeGraphConfigurationError(
          `Qdrant supports between 1 and ${String(MAX_DIMENSIONS)} dimensions; received ${String(dimensions)}.`,
          { context: { collection: name, dimensions } },
        );
      }
      await ensureCatalog();
      const workspace = ctx.workspace.root;
      const existing = await readEntry(name, ctx);
      if (existing !== undefined) {
        assertVectorCollectionSpacesCompatible(
          name,
          existing.vectorSpace,
          vectorSpace,
        );
        entries.set(entryKey(workspace, name), existing);
        return;
      }
      // Solo comparten colección los espacios de trabajo con el mismo espacio vectorial.
      const digest = await sha256Hex(
        JSON.stringify([
          isolation === 'collection' ? workspace : null,
          name,
          model,
          dimensions,
          metric,
          normalization,
        ]),
      );
      const physical = `${prefix}_${digest.slice(0, 32)}`;
      await createPhysical(physical, dimensions, DISTANCES[metric], ctx.signal);
      await createIndex(
        physical,
        WORKSPACE_FIELD,
        { type: 'keyword', is_tenant: isolation === 'payload' },
        ctx.signal,
      );
      await createIndex(physical, FACETS_FIELD, 'keyword', ctx.signal);
      for (const path of options.numericFields ?? []) {
        await createIndex(physical, numberField(path), 'float', ctx.signal);
      }
      const entry: CatalogEntry = {
        workspace,
        name,
        physical,
        vectorSpace: { model, dimensions, metric, normalization },
      };
      await request({
        method: 'PUT',
        path: `/collections/${catalog}/points?wait=true`,
        body: {
          points: [
            {
              id: await toPointId(workspace, name),
              vector: [0],
              payload: entry,
            },
          ],
        },
        signal: ctx.signal,
      });
      entries.set(entryKey(workspace, name), entry);
    },

    async listCollections(ctx): Promise<readonly VectorCollectionSpec[]> {
      throwIfAborted(ctx.signal);
      await ensureCatalog();
      const specs: VectorCollectionSpec[] = [];
      let offset: string | null | undefined;
      do {
        const { result }: QdrantScroll<{ payload: CatalogEntry }> =
          await request({
            method: 'POST',
            path: `/collections/${catalog}/points/scroll`,
            body: {
              filter: await scopedFilter(ctx),
              limit: 256,
              with_payload: true,
              offset,
            },
            signal: ctx.signal,
          });
        for (const { payload } of result.points) {
          specs.push({ name: payload.name, vectorSpace: payload.vectorSpace });
        }
        offset = result.next_page_offset;
      } while (offset !== null && offset !== undefined);
      return specs.sort((left, right) => compareIds(left.name, right.name));
    },

    async dropCollection(name, ctx) {
      throwIfAborted(ctx.signal);
      await ensureCatalog();
      entries.delete(entryKey(ctx.workspace.root, name));
      const entry = await readEntry(name, ctx);
      if (entry === undefined) {
        return;
      }
      // El catálogo se borra al final: si algo falla, la operación puede repetirse.
      if (isolation === 'collection') {
        await request({
          method: 'DELETE',
          path: `/collections/${entry.physical}`,
          signal: ctx.signal,
        });
      } else {
        await deletePoints(
          entry.physical,
          { filter: await scopedFilter(ctx) },
          ctx.signal,
          '?wait=true',
        );
      }
      await deletePoints(
        catalog,
        { points: [await toPointId(ctx.workspace.root, name)] },
        ctx.signal,
        '?wait=true',
      );
    },

    async upsert(name, records, ctx) {
      await withCollection(name, ctx, async ({ physical, vectorSpace }) => {
        for (const [index, record] of records.entries()) {
          assertVectorDimensions(
            vectorSpace.dimensions,
            record.vector,
            `${name}[${String(index)}].vector`,
          );
        }
        const unique = [
          ...new Map(records.map((record) => [record.id, record])).values(),
        ];
        for (let start = 0; start < unique.length; start += batchSize) {
          const points = await Promise.all(
            unique.slice(start, start + batchSize).map(async (record) => {
              const metadata = record.metadata ?? {};
              return {
                id: await toPointId(ctx.workspace.root, record.id),
                vector: normalizeVector(
                  vectorSpace.normalization,
                  record.vector,
                ),
                payload: {
                  id: record.id,
                  workspace: ctx.workspace.root,
                  metadata,
                  ...(await buildFacets(metadata)),
                },
              };
            }),
          );
          await request({
            method: 'PUT',
            path: `/collections/${physical}/points${writeQuery}`,
            body: { points },
            signal: ctx.signal,
          });
        }
      });
    },

    get: (name, ids, ctx) =>
      withCollection(name, ctx, async ({ physical }) => {
        const byId = new Map<string, VectorStoredRecord>();
        for (let start = 0; start < ids.length; start += batchSize) {
          const { result } = await request<{ result: readonly QdrantPoint[] }>({
            method: 'POST',
            path: `/collections/${physical}/points`,
            body: {
              ids: await Promise.all(
                ids
                  .slice(start, start + batchSize)
                  .map((id) => toPointId(ctx.workspace.root, id)),
              ),
              with_payload: RETURNED_FIELDS,
              with_vector: true,
            },
            signal: ctx.signal,
          });
          for (const point of result) {
            const record = toStored(point);
            byId.set(record.id, record);
          }
        }
        return ids.map((id) => byId.get(id));
      }),

    async delete(name, ids, ctx) {
      await withCollection(name, ctx, async ({ physical }) => {
        for (let start = 0; start < ids.length; start += batchSize) {
          const points = await Promise.all(
            ids
              .slice(start, start + batchSize)
              .map((id) => toPointId(ctx.workspace.root, id)),
          );
          await deletePoints(physical, { points }, ctx.signal);
        }
      });
    },

    async deleteByFilter(name, filter, ctx) {
      assertVectorStorageFilterSupported(provider, filter);
      await withCollection(name, ctx, async ({ physical }) =>
        deletePoints(
          physical,
          { filter: await scopedFilter(ctx, filter) },
          ctx.signal,
        ),
      );
    },

    async query(name, query, ctx) {
      assertVectorStorageFilterSupported(provider, query.filter);
      return withCollection(name, ctx, async ({ physical, vectorSpace }) => {
        assertVectorDimensions(
          vectorSpace.dimensions,
          query.vector,
          `${name}.query.vector`,
        );
        if (query.limit <= 0) {
          return [];
        }
        const { result } = await request<{
          result: { points: readonly QdrantPoint[] };
        }>({
          method: 'POST',
          path: `/collections/${physical}/points/query`,
          body: {
            query: normalizeVector(vectorSpace.normalization, query.vector),
            filter: await scopedFilter(ctx, query.filter),
            limit: query.limit,
            with_payload: RETURNED_FIELDS,
            with_vector: query.includeVectors === true,
            params: { exact: options.exact ?? false, hnsw_ef: options.hnswEf },
          },
          signal: ctx.signal,
        });
        return result.points
          .map((point) => ({
            id: point.payload!.id,
            score: toScore(vectorSpace.metric, point.score ?? 0),
            metadata: point.payload!.metadata,
            ...(query.includeVectors === true
              ? { vector: point.vector ?? [] }
              : {}),
          }))
          .filter(
            ({ score }) =>
              query.minScore === undefined || score >= query.minScore,
          )
          .sort(
            (left, right) =>
              right.score - left.score || compareIds(left.id, right.id),
          );
      });
    },

    async count(name, query, ctx) {
      assertVectorStorageFilterSupported(provider, query?.filter);
      return withCollection(name, ctx, async ({ physical }) => {
        const { result } = await request<{ result: { count: number } }>({
          method: 'POST',
          path: `/collections/${physical}/points/count`,
          body: { filter: await scopedFilter(ctx, query?.filter), exact: true },
          signal: ctx.signal,
        });
        return result.count;
      });
    },

    async list(name, query, ctx) {
      assertVectorStorageFilterSupported(provider, query.filter);
      return withCollection(name, ctx, async ({ physical }) => {
        const { result } = await request<QdrantScroll<QdrantPoint>>({
          method: 'POST',
          path: `/collections/${physical}/points/scroll`,
          body: {
            filter: await scopedFilter(ctx, query.filter),
            limit: query.limit,
            offset: query.cursor,
            with_payload: RETURNED_FIELDS,
            with_vector: true,
          },
          signal: ctx.signal,
        });
        const items = result.points.map(toStored);
        const next = result.next_page_offset;
        return next === null || next === undefined
          ? { items }
          : { items, nextCursor: next };
      });
    },
  };

  return provider;
}
