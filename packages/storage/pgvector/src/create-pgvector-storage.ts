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
  type VectorCollectionSpec,
  type VectorCollectionVectorSpace,
  type VectorFilter,
  type VectorMatch,
  type VectorQuery,
  type VectorStorageProvider,
  type VectorStoredRecord,
} from '@caeher/knowledge-graph-contracts';
import {
  sha256Hex,
  type JsonObject,
} from '@caeher/knowledge-graph-graph-model';
import { Pool, type PoolClient, type PoolConfig } from 'pg';

import { compileVectorFilter, SqlParameters } from './compile-filter.js';
import {
  assertExtensionVersion,
  CATALOG_TABLE,
  ensureCatalog,
  ensurePgVectorExtension,
  isVersionAtLeast,
  MIN_HALFVEC_VERSION,
  MIN_ITERATIVE_SCAN_VERSION,
  type PgVectorExtension,
} from './extension.js';
import {
  assertIndexOptions,
  createIndexSql,
  DISTANCE_OPERATORS,
  distanceToScore,
  ivfflatLists,
  MAX_DIMENSIONS,
  resolveColumnType,
  type PgVectorColumnType,
  type PgVectorIndexOptions,
} from './index-options.js';
import { quoteIdent, resolvePostgresSchema } from './quote-ident.js';
import { throwIfAborted } from './throw-if-aborted.js';

export interface PgVectorStorageOptions {
  readonly connectionString?: string | undefined;
  /** Pool de la aplicación, por ejemplo el de `storage-postgres`; no se cierra. */
  readonly pool?: Pool | undefined;
  readonly poolConfig?: PoolConfig | undefined;
  readonly schema?: string | undefined;
  readonly name?: string | undefined;
  /** Índice de las colecciones nuevas. Por defecto, HNSW. */
  readonly index?: PgVectorIndexOptions | undefined;
  /** `auto` elige `halfvec` si `vector` no puede indexar la dimensión. */
  readonly columnType?: PgVectorColumnType | 'auto' | undefined;
  /** Crea la extensión si falta; requiere permisos. Por defecto, `true`. */
  readonly createExtension?: boolean | undefined;
  /**
   * Qué hacer si el índice devuelve menos resultados de los pedidos: repetir la búsqueda
   * de forma exacta (por defecto) o registrar un aviso y devolver los encontrados.
   */
  readonly onShortResults?: 'exact' | 'warn' | undefined;
}

interface Collection {
  readonly vectorSpace: VectorCollectionVectorSpace;
  readonly columnType: PgVectorColumnType;
  readonly tableName: string;
  readonly table: string;
  hasIndex: boolean;
}

interface CatalogRow {
  readonly name: string;
  readonly table_name: string;
  readonly model: string;
  readonly dimensions: number;
  readonly metric: VectorCollectionVectorSpace['metric'];
  readonly normalization: VectorCollectionVectorSpace['normalization'];
  readonly column_type: PgVectorColumnType;
}

interface StoredRow {
  readonly id: string;
  readonly embedding: string;
  readonly metadata: JsonObject;
}

const UPSERT_BATCH = 500;
const UNDEFINED_TABLE = '42P01';
const COLLECTION_LOCK_CLASS = 1_802_084_469;

const toLiteral = (vector: readonly number[]): string => JSON.stringify(vector);

function spaceOf(row: CatalogRow): VectorCollectionVectorSpace {
  return {
    model: row.model,
    dimensions: row.dimensions,
    metric: row.metric,
    normalization: row.normalization,
  };
}

function compareMatches(left: VectorMatch, right: VectorMatch): number {
  return right.score - left.score || compareIds(left.id, right.id);
}

function where(
  filter: VectorFilter | undefined,
  parameters: SqlParameters,
): string {
  return filter === undefined
    ? 'true'
    : compileVectorFilter(filter, parameters);
}

function decodeStored(row: StoredRow): VectorStoredRecord {
  return {
    id: row.id,
    vector: JSON.parse(row.embedding) as number[],
    metadata: row.metadata,
  };
}

function createOwnedPool(options: PgVectorStorageOptions): Pool {
  if (options.poolConfig !== undefined) {
    return new Pool(options.poolConfig);
  }
  if (options.connectionString !== undefined) {
    return new Pool({ connectionString: options.connectionString });
  }
  throw new KnowledgeGraphConfigurationError(
    'pgvector storage requires a pool, poolConfig, or connectionString.',
  );
}

/** Almacenamiento vectorial en PostgreSQL con la extensión pgvector. */
export function createPgVectorStorage(
  options: PgVectorStorageOptions,
): VectorStorageProvider {
  const schema = resolvePostgresSchema(options.schema);
  const quotedSchema = quoteIdent(schema, 'schema');
  const catalog = `${quotedSchema}.${CATALOG_TABLE}`;
  const index: PgVectorIndexOptions = options.index ?? { type: 'hnsw' };
  assertIndexOptions(index);
  const ownsPool = options.pool === undefined;
  const pool = options.pool ?? createOwnedPool(options);
  const collections = new Map<string, Collection>();
  let ready: Promise<PgVectorExtension> | undefined;
  let closed = false;

  async function ensureReady(): Promise<PgVectorExtension> {
    if (closed) {
      throw new KnowledgeGraphConfigurationError(
        'pgvector storage has already been disposed.',
      );
    }
    ready ??= (async () => {
      const extension = await ensurePgVectorExtension(
        pool,
        options.createExtension ?? true,
      );
      await ensureCatalog(pool, schema);
      return extension;
    })();
    try {
      return await ready;
    } catch (error) {
      // Un fallo de conexión no debe impedir los intentos posteriores.
      ready = undefined;
      throw error;
    }
  }

  const cacheKey = (ctx: ProcessingContext, name: string) =>
    JSON.stringify([ctx.workspace.root, name]);

  async function inTransaction<T>(
    run: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await run(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async function lockCollection(
    client: PoolClient,
    key: string,
  ): Promise<void> {
    await client.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
      COLLECTION_LOCK_CLASS,
      key,
    ]);
  }

  async function loadCollection(
    db: Pool | PoolClient,
    name: string,
    ctx: ProcessingContext,
  ): Promise<Collection | undefined> {
    const result = await db.query<CatalogRow & { has_index: boolean }>(
      `SELECT c.*, EXISTS (
         SELECT 1 FROM pg_indexes i
         WHERE i.schemaname = $3 AND i.indexname = c.table_name || '_ann'
       ) AS has_index
       FROM ${catalog} c WHERE c.workspace = $1 AND c.name = $2`,
      [ctx.workspace.root, name, schema],
    );
    const row = result.rows[0];
    return row === undefined
      ? undefined
      : {
          vectorSpace: spaceOf(row),
          columnType: row.column_type,
          tableName: row.table_name,
          table: `${quotedSchema}.${quoteIdent(row.table_name)}`,
          hasIndex: row.has_index,
        };
  }

  /** Ejecuta con la colección en caché y la relee si otro proceso borró su tabla. */
  async function withCollection<T>(
    name: string,
    ctx: ProcessingContext,
    run: (collection: Collection, extension: PgVectorExtension) => Promise<T>,
  ): Promise<T> {
    throwIfAborted(ctx.signal);
    const extension = await ensureReady();
    const key = cacheKey(ctx, name);
    for (let attempt = 0; ; attempt += 1) {
      const collection =
        collections.get(key) ?? (await loadCollection(pool, name, ctx));
      if (collection === undefined) {
        throw new KnowledgeGraphNotFoundError(
          `Vector collection "${name}" does not exist in workspace "${ctx.workspace.root}".`,
          { context: { collection: name } },
        );
      }
      collections.set(key, collection);
      try {
        return await run(collection, extension);
      } catch (error) {
        if (
          attempt > 0 ||
          (error as { code?: unknown }).code !== UNDEFINED_TABLE
        ) {
          throw error;
        }
        collections.delete(key);
      }
    }
  }

  function annIndexSql(
    collection: Collection,
    extension: PgVectorExtension,
  ): string | undefined {
    return index.type === 'none'
      ? undefined
      : createIndexSql(index, {
          name: quoteIdent(`${collection.tableName}_ann`),
          table: collection.table,
          extensionSchema: extension.schema,
          columnType: collection.columnType,
          metric: collection.vectorSpace.metric,
        });
  }

  /** IVFFlat agrupa las filas existentes: se crea cuando ya hay suficientes. */
  async function buildIvfflatIndex(
    collection: Collection,
    extension: PgVectorExtension,
  ): Promise<void> {
    const sql = annIndexSql(collection, extension);
    if (index.type !== 'ivfflat' || collection.hasIndex || sql === undefined) {
      return;
    }
    const required = index.buildAfterRows ?? ivfflatLists(index) * 10;
    const result = await pool.query<{ rows: number }>(
      `SELECT COUNT(*)::int AS rows FROM (SELECT 1 FROM ${collection.table} LIMIT $1) sample`,
      [required],
    );
    if ((result.rows[0]?.rows ?? 0) < required) {
      return;
    }
    await inTransaction(async (client) => {
      await lockCollection(client, collection.tableName);
      await client.query(sql);
    });
    collection.hasIndex = true;
  }

  async function search(
    db: Pool | PoolClient,
    collection: Collection,
    extension: PgVectorExtension,
    query: VectorQuery,
    exact: boolean,
  ): Promise<VectorMatch[]> {
    const { vectorSpace, columnType, table } = collection;
    const parameters = new SqlParameters();
    const target = parameters.add(
      toLiteral(normalizeVector(vectorSpace.normalization, query.vector)),
    );
    const distance = `embedding OPERATOR(${extension.schema}.${DISTANCE_OPERATORS[vectorSpace.metric]}) ${target}::${extension.schema}.${columnType}(${String(vectorSpace.dimensions)})`;
    // La expresión condicional impide usar el índice y ordena los vectores nulos como score 0.
    const order = exact
      ? `CASE WHEN (${distance}) = 'NaN'::float8 THEN 1 ELSE (${distance}) END, id`
      : distance;
    const condition = where(query.filter, parameters);
    const vectorColumn =
      query.includeVectors === true ? ', embedding::text AS embedding' : '';
    const result = await db.query<{
      id: string;
      distance: number;
      metadata: JsonObject;
      embedding?: string;
    }>(
      `SELECT id, (${distance})::float8 AS distance, metadata${vectorColumn}
       FROM ${table} WHERE ${condition}
       ORDER BY ${order} LIMIT ${parameters.add(query.limit)}`,
      parameters.values,
    );
    return result.rows
      .map((row) => ({
        id: row.id,
        score: distanceToScore(vectorSpace.metric, row.distance),
        metadata: row.metadata,
        ...(row.embedding === undefined
          ? {}
          : { vector: JSON.parse(row.embedding) as number[] }),
      }))
      .sort(compareMatches);
  }

  async function searchWithIndex(
    collection: Collection,
    extension: PgVectorExtension,
    query: VectorQuery,
  ): Promise<VectorMatch[]> {
    const settings: [string, string][] = [];
    const iterative = isVersionAtLeast(
      extension.version,
      MIN_ITERATIVE_SCAN_VERSION,
    );
    if (index.type === 'ivfflat') {
      const probes = index.probes ?? Math.ceil(Math.sqrt(ivfflatLists(index)));
      settings.push(['ivfflat.probes', String(probes)]);
      if (iterative) {
        settings.push(['ivfflat.iterative_scan', 'relaxed_order']);
      }
    } else if (index.type === 'hnsw') {
      const efSearch = Math.max(index.efSearch ?? 40, query.limit);
      settings.push(['hnsw.ef_search', String(Math.min(1_000, efSearch))]);
      if (iterative) {
        settings.push(['hnsw.iterative_scan', 'strict_order']);
      }
    }
    return inTransaction(async (client) => {
      for (const [name, value] of settings) {
        await client.query('SELECT set_config($1, $2, true)', [name, value]);
      }
      return search(client, collection, extension, query, false);
    });
  }

  async function createCollection(
    client: PoolClient,
    { name, vectorSpace }: VectorCollectionSpec,
    extension: PgVectorExtension,
    ctx: ProcessingContext,
  ): Promise<Collection> {
    const columnType = resolveColumnType(
      options.columnType ?? 'auto',
      index,
      vectorSpace.dimensions,
    );
    if (columnType === 'halfvec') {
      assertExtensionVersion(
        extension.version,
        MIN_HALFVEC_VERSION,
        '"halfvec" columns',
      );
    }
    // El nombre incluye el espacio vectorial: una colección recreada con otro usa otra tabla.
    const digest = await sha256Hex(
      JSON.stringify([
        ctx.workspace.root,
        name,
        vectorSpace.model,
        vectorSpace.dimensions,
        vectorSpace.metric,
        vectorSpace.normalization,
      ]),
    );
    const tableName = `vectors_${digest.slice(0, 32)}`;
    const collection: Collection = {
      vectorSpace: { ...vectorSpace },
      columnType,
      tableName,
      table: `${quotedSchema}.${quoteIdent(tableName)}`,
      hasIndex: index.type === 'hnsw',
    };
    await client.query(`CREATE TABLE ${collection.table} (
      id TEXT COLLATE "C" PRIMARY KEY,
      embedding ${extension.schema}.${columnType}(${String(vectorSpace.dimensions)}) NOT NULL,
      metadata JSONB NOT NULL
    )`);
    await client.query(
      `CREATE INDEX ${quoteIdent(`${tableName}_metadata`)} ON ${collection.table} USING GIN (metadata jsonb_path_ops)`,
    );
    const annSql = annIndexSql(collection, extension);
    if (index.type === 'hnsw' && annSql !== undefined) {
      await client.query(annSql);
    }
    await client.query(
      `INSERT INTO ${catalog}
         (workspace, name, table_name, model, dimensions, metric, normalization, column_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        ctx.workspace.root,
        name,
        tableName,
        vectorSpace.model,
        vectorSpace.dimensions,
        vectorSpace.metric,
        vectorSpace.normalization,
        columnType,
      ],
    );
    return collection;
  }

  const provider: VectorStorageProvider = {
    name: options.name ?? 'pgvector-storage',
    version: '0.0.0',
    kind: 'vector-storage',
    execution: 'remote',
    capabilities:
      index.type === 'none'
        ? ['exact-search', 'pre-filter', 'strong-consistency']
        : ['approximate-search', 'post-filter', 'strong-consistency'],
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
      await ensureReady();
    },

    async healthCheck() {
      try {
        await ensureReady();
        await pool.query('SELECT 1');
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        };
      }
    },

    async dispose() {
      if (closed) {
        return;
      }
      closed = true;
      collections.clear();
      if (ownsPool) {
        await pool.end();
      }
    },

    async ensureCollection(spec, ctx) {
      throwIfAborted(ctx.signal);
      const { dimensions, metric } = spec.vectorSpace;
      assertVectorStorageMetricSupported(provider, metric);
      if (
        !Number.isInteger(dimensions) ||
        dimensions < 1 ||
        dimensions > MAX_DIMENSIONS
      ) {
        throw new KnowledgeGraphConfigurationError(
          `pgvector supports between 1 and ${String(MAX_DIMENSIONS)} dimensions; received ${String(dimensions)}.`,
          { context: { collection: spec.name, dimensions } },
        );
      }
      const extension = await ensureReady();
      const key = cacheKey(ctx, spec.name);
      const collection = await inTransaction(async (client) => {
        await lockCollection(client, key);
        const existing = await loadCollection(client, spec.name, ctx);
        if (existing === undefined) {
          return createCollection(client, spec, extension, ctx);
        }
        assertVectorCollectionSpacesCompatible(
          spec.name,
          existing.vectorSpace,
          spec.vectorSpace,
        );
        return existing;
      });
      collections.set(key, collection);
    },

    async listCollections(ctx): Promise<readonly VectorCollectionSpec[]> {
      throwIfAborted(ctx.signal);
      await ensureReady();
      const result = await pool.query<CatalogRow>(
        `SELECT * FROM ${catalog} WHERE workspace = $1 ORDER BY name`,
        [ctx.workspace.root],
      );
      return result.rows.map((row) => ({
        name: row.name,
        vectorSpace: spaceOf(row),
      }));
    },

    async dropCollection(name, ctx) {
      throwIfAborted(ctx.signal);
      await ensureReady();
      const key = cacheKey(ctx, name);
      collections.delete(key);
      await inTransaction(async (client) => {
        await lockCollection(client, key);
        const result = await client.query<{ table_name: string }>(
          `DELETE FROM ${catalog} WHERE workspace = $1 AND name = $2 RETURNING table_name`,
          [ctx.workspace.root, name],
        );
        const table = result.rows[0]?.table_name;
        if (table !== undefined) {
          await client.query(
            `DROP TABLE IF EXISTS ${quotedSchema}.${quoteIdent(table)}`,
          );
        }
      });
    },

    async upsert(name, records, ctx) {
      await withCollection(name, ctx, async (collection, extension) => {
        const { dimensions, normalization } = collection.vectorSpace;
        for (const [position, record] of records.entries()) {
          assertVectorDimensions(
            dimensions,
            record.vector,
            `${name}[${String(position)}].vector`,
          );
        }
        // `ON CONFLICT` no admite dos veces la misma fila: prevalece la última. El orden
        // por id evita bloqueos mutuos entre escrituras concurrentes.
        const unique = [
          ...new Map(records.map((record) => [record.id, record])).values(),
        ].sort((left, right) => compareIds(left.id, right.id));
        if (unique.length === 0) {
          return;
        }
        await inTransaction(async (client) => {
          for (let start = 0; start < unique.length; start += UPSERT_BATCH) {
            throwIfAborted(ctx.signal);
            const batch = unique.slice(start, start + UPSERT_BATCH);
            await client.query(
              `INSERT INTO ${collection.table} (id, embedding, metadata)
               SELECT r.id, r.embedding::${extension.schema}.${collection.columnType}(${String(dimensions)}), r.metadata::jsonb
               FROM unnest($1::text[], $2::text[], $3::text[]) AS r(id, embedding, metadata)
               ON CONFLICT (id) DO UPDATE SET
                 embedding = EXCLUDED.embedding,
                 metadata = EXCLUDED.metadata`,
              [
                batch.map((record) => record.id),
                batch.map((record) =>
                  toLiteral(normalizeVector(normalization, record.vector)),
                ),
                batch.map((record) => JSON.stringify(record.metadata ?? {})),
              ],
            );
          }
        });
        await buildIvfflatIndex(collection, extension);
      });
    },

    get: (name, ids, ctx) =>
      withCollection(name, ctx, async (collection) => {
        const result = await pool.query<StoredRow>(
          `SELECT id, embedding::text AS embedding, metadata
           FROM ${collection.table} WHERE id = ANY($1::text[])`,
          [[...ids]],
        );
        const byId = new Map(
          result.rows.map((row) => [row.id, decodeStored(row)]),
        );
        return ids.map((id) => byId.get(id));
      }),

    async delete(name, ids, ctx) {
      await withCollection(name, ctx, (collection) =>
        pool.query(
          `DELETE FROM ${collection.table} WHERE id = ANY($1::text[])`,
          [[...ids]],
        ),
      );
    },

    async deleteByFilter(name, filter, ctx) {
      assertVectorStorageFilterSupported(provider, filter);
      await withCollection(name, ctx, (collection) => {
        const parameters = new SqlParameters();
        return pool.query(
          `DELETE FROM ${collection.table} WHERE ${where(filter, parameters)}`,
          parameters.values,
        );
      });
    },

    async query(name, query, ctx) {
      assertVectorStorageFilterSupported(provider, query.filter);
      return withCollection(name, ctx, async (collection, extension) => {
        assertVectorDimensions(
          collection.vectorSpace.dimensions,
          query.vector,
          `${name}.query.vector`,
        );
        if (query.limit <= 0) {
          return [];
        }
        let matches: VectorMatch[] | undefined;
        if (collection.hasIndex && index.type !== 'none') {
          matches = await searchWithIndex(collection, extension, query);
          if (matches.length < query.limit) {
            if (options.onShortResults === 'warn') {
              ctx.logger.warn(
                'pgvector index returned fewer results than requested',
                {
                  collection: name,
                  requested: query.limit,
                  returned: matches.length,
                },
              );
            } else {
              matches = undefined;
            }
          }
        }
        matches ??= await search(pool, collection, extension, query, true);
        const { minScore } = query;
        return minScore === undefined
          ? matches
          : matches.filter((match) => match.score >= minScore);
      });
    },

    async count(name, query, ctx) {
      assertVectorStorageFilterSupported(provider, query?.filter);
      return withCollection(name, ctx, async (collection) => {
        const parameters = new SqlParameters();
        const result = await pool.query<{ total: string }>(
          `SELECT COUNT(*) AS total FROM ${collection.table} WHERE ${where(query?.filter, parameters)}`,
          parameters.values,
        );
        return Number(result.rows[0]?.total ?? 0);
      });
    },

    async list(name, query, ctx) {
      assertVectorStorageFilterSupported(provider, query.filter);
      return withCollection(name, ctx, async (collection) => {
        const parameters = new SqlParameters();
        const condition = where(query.filter, parameters);
        const after =
          query.cursor === undefined
            ? ''
            : ` AND id > ${parameters.add(query.cursor)}`;
        const result = await pool.query<StoredRow>(
          `SELECT id, embedding::text AS embedding, metadata
           FROM ${collection.table} WHERE ${condition}${after}
           ORDER BY id LIMIT ${parameters.add(query.limit + 1)}`,
          parameters.values,
        );
        const items = result.rows.slice(0, query.limit).map(decodeStored);
        const last = items.at(-1);
        return result.rows.length > query.limit && last !== undefined
          ? { items, nextCursor: last.id }
          : { items };
      });
    },
  };

  return provider;
}
