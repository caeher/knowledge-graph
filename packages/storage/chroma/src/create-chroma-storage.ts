import {
  assertVectorCollectionSpacesCompatible,
  assertVectorDimensions,
  assertVectorStorageFilterSupported,
  assertVectorStorageMetricSupported,
  compareIds,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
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
import { sha256Hex } from '@caeher/knowledge-graph-graph-model';

import {
  compileVectorFilter,
  SUPPORTED_FILTER_OPERATORS,
  type ChromaWhere,
} from './compile-filter.js';
import {
  decodeMetadata,
  encodeMetadata,
  type ChromaMetadata,
} from './encode-metadata.js';
import { createRestClient, type FetchLike } from './rest-client.js';
import { throwIfAborted } from './throw-if-aborted.js';

export interface ChromaStorageOptions {
  readonly url: string;
  readonly apiKey?: SecretRef | undefined;
  /** Cabecera que lleva la clave. Por defecto, `x-chroma-token`. */
  readonly apiKeyHeader?: 'x-chroma-token' | 'authorization' | undefined;
  readonly tenant?: string | undefined;
  readonly database?: string | undefined;
  readonly name?: string | undefined;
  /** Prefijo de las colecciones creadas. Por defecto, `kg`. */
  readonly prefix?: string | undefined;
  /** Se reduce al máximo que anuncie el servidor. */
  readonly batchSize?: number | undefined;
  readonly hnsw?:
    | {
        readonly efConstruction?: number | undefined;
        readonly efSearch?: number | undefined;
        readonly maxNeighbors?: number | undefined;
      }
    | undefined;
  readonly fetch?: FetchLike | undefined;
}

interface Collection {
  readonly id: string;
  readonly spec: VectorCollectionSpec;
}

interface ChromaCollection {
  readonly id: string;
  readonly name: string;
  readonly metadata?: Readonly<Record<string, unknown>> | null;
}

interface ChromaRecords {
  readonly ids: readonly string[];
  readonly embeddings?: readonly (readonly number[])[] | null;
  readonly metadatas?:
    readonly (Readonly<Record<string, unknown>> | null)[] | null;
}

interface StoredSpec extends VectorCollectionSpec {
  readonly workspace: string;
}

const SPACES: Readonly<Record<VectorDistanceMetric, string>> = {
  cosine: 'cosine',
  dot: 'ip',
  euclidean: 'l2',
};
const SPEC_KEY = 'knowledge-graph';
const DEFAULT_BATCH_SIZE = 1_000;
const PAGE_SIZE = 1_000;

/** Chroma devuelve `1 - cos`, `1 - dot` y la distancia euclidiana al cuadrado. */
function toScore(metric: VectorDistanceMetric, distance: number): number {
  switch (metric) {
    case 'cosine':
      return Math.max(-1, Math.min(1, 1 - distance));
    case 'dot':
      return 1 - distance;
    case 'euclidean':
      return 1 / (1 + Math.sqrt(Math.max(0, distance)));
    default: {
      const _exhaustive: never = metric;
      return _exhaustive;
    }
  }
}

function readSpec(collection: ChromaCollection): StoredSpec | undefined {
  const value = collection.metadata?.[SPEC_KEY];
  return typeof value === 'string'
    ? (JSON.parse(value) as StoredSpec)
    : undefined;
}

function toStored(records: ChromaRecords): VectorStoredRecord[] {
  return records.ids.map((id, index) => ({
    id,
    vector: records.embeddings?.[index] ?? [],
    metadata: decodeMetadata(records.metadatas?.[index]),
  }));
}

function parseOffset(cursor: string | undefined): number {
  if (cursor === undefined) {
    return 0;
  }
  const offset = Number(cursor);
  if (!Number.isSafeInteger(offset) || offset < 0) {
    throw new KnowledgeGraphConfigurationError('Invalid Chroma list cursor.', {
      context: { cursor },
    });
  }
  return offset;
}

/** Almacenamiento vectorial en Chroma mediante su API REST v2. */
export function createChromaStorage(
  options: ChromaStorageOptions,
): VectorStorageProvider {
  const prefix = options.prefix ?? 'kg';
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(prefix)) {
    throw new KnowledgeGraphConfigurationError(
      'Chroma prefix must start with a letter or digit and contain only letters, digits, "_" or "-" (max 64 characters).',
      { context: { prefix } },
    );
  }
  const requestedBatch = options.batchSize ?? DEFAULT_BATCH_SIZE;
  if (!Number.isInteger(requestedBatch) || requestedBatch < 1) {
    throw new KnowledgeGraphConfigurationError(
      'Chroma batchSize must be a positive integer.',
      { context: { batchSize: requestedBatch } },
    );
  }
  const request = createRestClient({
    service: 'Chroma',
    url: options.url,
    apiKey: options.apiKey,
    authHeaders: (apiKey): Record<string, string> =>
      options.apiKeyHeader === 'authorization'
        ? { authorization: `Bearer ${apiKey}` }
        : { 'x-chroma-token': apiKey },
    fetch: options.fetch,
  });
  const root = `/api/v2/tenants/${encodeURIComponent(options.tenant ?? 'default_tenant')}/databases/${encodeURIComponent(options.database ?? 'default_database')}/collections`;
  const collections = new Map<string, Collection>();
  let batchSizeReady: Promise<number> | undefined;

  async function resolveBatchSize(): Promise<number> {
    batchSizeReady ??= request<{ max_batch_size?: number }>({
      method: 'GET',
      path: '/api/v2/pre-flight-checks',
    }).then(({ max_batch_size: maximum }) =>
      Math.min(requestedBatch, maximum ?? requestedBatch),
    );
    try {
      return await batchSizeReady;
    } catch (error) {
      batchSizeReady = undefined;
      throw error;
    }
  }

  async function inBatches<T>(
    items: readonly T[],
    run: (batch: readonly T[]) => Promise<unknown>,
  ): Promise<void> {
    if (items.length === 0) {
      return;
    }
    const size = await resolveBatchSize();
    for (let start = 0; start < items.length; start += size) {
      await run(items.slice(start, start + size));
    }
  }

  async function physicalName(
    name: string,
    ctx: ProcessingContext,
  ): Promise<string> {
    const digest = await sha256Hex(JSON.stringify([ctx.workspace.root, name]));
    return `${prefix}-${digest.slice(0, 32)}`;
  }

  async function loadCollection(
    physical: string,
    ctx: ProcessingContext,
  ): Promise<Collection | undefined> {
    try {
      const found = await request<ChromaCollection>({
        method: 'GET',
        path: `${root}/${physical}`,
        signal: ctx.signal,
      });
      const spec = readSpec(found);
      return spec === undefined ? undefined : { id: found.id, spec };
    } catch (error) {
      if (error instanceof KnowledgeGraphNotFoundError) {
        return undefined;
      }
      throw error;
    }
  }

  /** Ejecuta con la colección en caché y la relee si otro proceso la recreó. */
  async function withCollection<T>(
    name: string,
    ctx: ProcessingContext,
    run: (path: string, space: VectorCollectionVectorSpace) => Promise<T>,
  ): Promise<T> {
    throwIfAborted(ctx.signal);
    const physical = await physicalName(name, ctx);
    for (let attempt = 0; ; attempt += 1) {
      const collection =
        collections.get(physical) ?? (await loadCollection(physical, ctx));
      if (collection === undefined) {
        throw new KnowledgeGraphNotFoundError(
          `Vector collection "${name}" does not exist in workspace "${ctx.workspace.root}".`,
          { context: { collection: name } },
        );
      }
      collections.set(physical, collection);
      try {
        return await run(
          `${root}/${collection.id}`,
          collection.spec.vectorSpace,
        );
      } catch (error) {
        if (attempt > 0 || !(error instanceof KnowledgeGraphNotFoundError)) {
          throw error;
        }
        collections.delete(physical);
      }
    }
  }

  /** `false` indica que ningún registro puede cumplir el filtro. */
  async function compileWhere(
    filter: VectorFilter | undefined,
  ): Promise<{ readonly where?: ChromaWhere } | false> {
    assertVectorStorageFilterSupported(provider, filter);
    const where = filter === undefined || (await compileVectorFilter(filter));
    return typeof where === 'boolean' ? where && {} : { where };
  }

  const post = <T>(
    path: string,
    body: unknown,
    ctx: ProcessingContext,
  ): Promise<T> =>
    request<T>({ method: 'POST', path, body, signal: ctx.signal });

  async function matchingIds(
    path: string,
    where: { readonly where?: ChromaWhere },
    ctx: ProcessingContext,
  ): Promise<string[]> {
    const ids: string[] = [];
    for (;;) {
      const page = await post<ChromaRecords>(
        `${path}/get`,
        { ...where, limit: PAGE_SIZE, offset: ids.length, include: [] },
        ctx,
      );
      ids.push(...page.ids);
      if (page.ids.length < PAGE_SIZE) {
        return ids;
      }
    }
  }

  const provider: VectorStorageProvider = {
    name: options.name ?? 'chroma-storage',
    version: '0.0.0',
    kind: 'vector-storage',
    execution: 'remote',
    capabilities: ['approximate-search', 'pre-filter', 'strong-consistency'],
    vectorStorageLimits: {
      supportedMetrics: ['cosine', 'dot', 'euclidean'],
      supportedFilterOperators: SUPPORTED_FILTER_OPERATORS,
    },

    async initialize() {
      await resolveBatchSize();
    },

    async healthCheck() {
      try {
        await request({ method: 'GET', path: '/api/v2/heartbeat' });
        // El latido no exige credenciales; el listado sí.
        await request({ method: 'GET', path: `${root}?limit=1` });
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
      const { model, dimensions, metric, normalization } = vectorSpace;
      assertVectorStorageMetricSupported(provider, metric);
      if (!Number.isInteger(dimensions) || dimensions < 1) {
        throw new KnowledgeGraphConfigurationError(
          `Vector dimensions must be a positive integer; received ${String(dimensions)}.`,
          { context: { collection: name, dimensions } },
        );
      }
      const physical = await physicalName(name, ctx);
      let collection = await loadCollection(physical, ctx);
      if (collection === undefined) {
        const stored: StoredSpec = {
          workspace: ctx.workspace.root,
          name,
          vectorSpace: { model, dimensions, metric, normalization },
        };
        // Si otro proceso la creó a la vez, se recibe la suya y se comprueba.
        const created = await post<ChromaCollection>(
          root,
          {
            name: physical,
            get_or_create: true,
            metadata: { [SPEC_KEY]: JSON.stringify(stored) },
            configuration: {
              hnsw: {
                space: SPACES[metric],
                ef_construction: options.hnsw?.efConstruction,
                ef_search: options.hnsw?.efSearch,
                max_neighbors: options.hnsw?.maxNeighbors,
              },
            },
          },
          ctx,
        );
        collection = { id: created.id, spec: readSpec(created) ?? stored };
      }
      assertVectorCollectionSpacesCompatible(
        name,
        collection.spec.vectorSpace,
        vectorSpace,
      );
      collections.set(physical, collection);
    },

    async listCollections(ctx): Promise<readonly VectorCollectionSpec[]> {
      throwIfAborted(ctx.signal);
      const specs: VectorCollectionSpec[] = [];
      for (let offset = 0; ; offset += PAGE_SIZE) {
        const page = await request<readonly ChromaCollection[]>({
          method: 'GET',
          path: `${root}?limit=${String(PAGE_SIZE)}&offset=${String(offset)}`,
          signal: ctx.signal,
        });
        for (const collection of page) {
          const spec = collection.name.startsWith(`${prefix}-`)
            ? readSpec(collection)
            : undefined;
          if (spec?.workspace === ctx.workspace.root) {
            specs.push({ name: spec.name, vectorSpace: spec.vectorSpace });
          }
        }
        if (page.length < PAGE_SIZE) {
          return specs.sort((left, right) => compareIds(left.name, right.name));
        }
      }
    },

    async dropCollection(name, ctx) {
      throwIfAborted(ctx.signal);
      const physical = await physicalName(name, ctx);
      collections.delete(physical);
      try {
        await request({
          method: 'DELETE',
          path: `${root}/${physical}`,
          signal: ctx.signal,
        });
      } catch (error) {
        if (!(error instanceof KnowledgeGraphNotFoundError)) {
          throw error;
        }
      }
    },

    async upsert(name, records, ctx) {
      await withCollection(name, ctx, async (path, space) => {
        for (const [index, record] of records.entries()) {
          assertVectorDimensions(
            space.dimensions,
            record.vector,
            `${name}[${String(index)}].vector`,
          );
        }
        const unique = [
          ...new Map(records.map((record) => [record.id, record])).values(),
        ];
        await inBatches(unique, async (batch) => {
          const ids = batch.map((record) => record.id);
          // Chroma fusiona los metadatos: las claves antiguas se eliminan con `null`.
          const existing = await post<ChromaRecords>(
            `${path}/get`,
            { ids, include: ['metadatas'] },
            ctx,
          );
          const previous = new Map(
            existing.ids.map((id, index) => [
              id,
              Object.keys(existing.metadatas?.[index] ?? {}),
            ]),
          );
          const metadatas = await Promise.all(
            batch.map(async (record) => {
              const metadata: ChromaMetadata = {};
              for (const key of previous.get(record.id) ?? []) {
                metadata[key] = null;
              }
              return Object.assign(
                metadata,
                await encodeMetadata(record.metadata ?? {}),
              );
            }),
          );
          await post(
            `${path}/upsert`,
            {
              ids,
              embeddings: batch.map((record) =>
                normalizeVector(space.normalization, record.vector),
              ),
              metadatas,
            },
            ctx,
          );
        });
      });
    },

    get: (name, ids, ctx) =>
      withCollection(name, ctx, async (path) => {
        const byId = new Map<string, VectorStoredRecord>();
        await inBatches([...new Set(ids)], async (batch) => {
          const found = await post<ChromaRecords>(
            `${path}/get`,
            { ids: batch, include: ['metadatas', 'embeddings'] },
            ctx,
          );
          for (const record of toStored(found)) {
            byId.set(record.id, record);
          }
        });
        return ids.map((id) => byId.get(id));
      }),

    async delete(name, ids, ctx) {
      await withCollection(name, ctx, (path) =>
        inBatches(ids, (batch) => post(`${path}/delete`, { ids: batch }, ctx)),
      );
    },

    async deleteByFilter(name, filter, ctx) {
      const where = await compileWhere(filter);
      await withCollection(name, ctx, async (path) => {
        if (where === false) {
          return;
        }
        await inBatches(await matchingIds(path, where, ctx), (batch) =>
          post(`${path}/delete`, { ids: batch }, ctx),
        );
      });
    },

    async query(name, query, ctx) {
      const where = await compileWhere(query.filter);
      return withCollection(name, ctx, async (path, space) => {
        assertVectorDimensions(
          space.dimensions,
          query.vector,
          `${name}.query.vector`,
        );
        // Chroma cierra la conexión si se piden cero resultados.
        if (where === false || query.limit <= 0) {
          return [];
        }
        const includeVectors = query.includeVectors === true;
        const result = await post<{
          ids: readonly (readonly string[])[];
          distances: readonly (readonly number[])[];
          metadatas: readonly ChromaRecords['metadatas'][];
          embeddings?: readonly ChromaRecords['embeddings'][] | null;
        }>(
          `${path}/query`,
          {
            ...where,
            query_embeddings: [
              normalizeVector(space.normalization, query.vector),
            ],
            n_results: query.limit,
            include: [
              'distances',
              'metadatas',
              ...(includeVectors ? ['embeddings'] : []),
            ],
          },
          ctx,
        );
        return (result.ids[0] ?? [])
          .map((id, index) => ({
            id,
            score: toScore(space.metric, result.distances[0]?.[index] ?? 0),
            metadata: decodeMetadata(result.metadatas[0]?.[index]),
            ...(includeVectors
              ? { vector: result.embeddings?.[0]?.[index] ?? [] }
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
      const where = await compileWhere(query?.filter);
      return withCollection(name, ctx, async (path) => {
        if (where === false) {
          return 0;
        }
        return where.where === undefined
          ? request<number>({
              method: 'GET',
              path: `${path}/count`,
              signal: ctx.signal,
            })
          : (await matchingIds(path, where, ctx)).length;
      });
    },

    async list(name, query, ctx) {
      const where = await compileWhere(query.filter);
      const offset = parseOffset(query.cursor);
      return withCollection(name, ctx, async (path) => {
        if (where === false || query.limit <= 0) {
          return { items: [] };
        }
        const page = await post<ChromaRecords>(
          `${path}/get`,
          {
            ...where,
            limit: query.limit + 1,
            offset,
            include: ['metadatas', 'embeddings'],
          },
          ctx,
        );
        const items = toStored(page).slice(0, query.limit);
        return page.ids.length > query.limit
          ? { items, nextCursor: String(offset + query.limit) }
          : { items };
      });
    },
  };

  return provider;
}
