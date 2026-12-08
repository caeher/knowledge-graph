import {
  KnowledgeGraphConfigurationError,
  type VectorDistanceMetric,
} from '@caeher/knowledge-graph-contracts';

export type PgVectorColumnType = 'vector' | 'halfvec';

/** Sin índice, todas las búsquedas son exactas. */
export interface PgVectorNoIndex {
  readonly type: 'none';
}

export interface PgVectorHnswIndex {
  readonly type: 'hnsw';
  readonly m?: number | undefined;
  readonly efConstruction?: number | undefined;
  readonly efSearch?: number | undefined;
}

export interface PgVectorIvfflatIndex {
  readonly type: 'ivfflat';
  readonly lists?: number | undefined;
  readonly probes?: number | undefined;
  /**
   * Filas necesarias para crear el índice. Con la tabla vacía los centroides serían
   * arbitrarios; hasta entonces la búsqueda es exacta. Por defecto, `lists * 10`.
   */
  readonly buildAfterRows?: number | undefined;
}

export type PgVectorIndexOptions =
  PgVectorNoIndex | PgVectorHnswIndex | PgVectorIvfflatIndex;

/** Dimensiones máximas que pgvector permite indexar con cada tipo. */
export const MAX_INDEXED_DIMENSIONS: Readonly<
  Record<PgVectorColumnType, number>
> = { vector: 2_000, halfvec: 4_000 };

export const MAX_DIMENSIONS = 16_000;
const DEFAULT_LISTS = 100;

export function ivfflatLists(index: PgVectorIvfflatIndex): number {
  return index.lists ?? DEFAULT_LISTS;
}

function assertInteger(
  value: number | undefined,
  label: string,
  minimum: number,
  maximum: number,
): void {
  if (
    value !== undefined &&
    (!Number.isInteger(value) || value < minimum || value > maximum)
  ) {
    throw new KnowledgeGraphConfigurationError(
      `pgvector option "${label}" must be an integer between ${String(minimum)} and ${String(maximum)}.`,
      { context: { [label]: value } },
    );
  }
}

/** Las opciones del índice se escriben en DDL, que no admite parámetros. */
export function assertIndexOptions(index: PgVectorIndexOptions): void {
  switch (index.type) {
    case 'none':
      return;
    case 'hnsw':
      assertInteger(index.m, 'm', 2, 100);
      assertInteger(index.efConstruction, 'efConstruction', 4, 1_000);
      assertInteger(index.efSearch, 'efSearch', 1, 1_000);
      if ((index.efConstruction ?? 64) < 2 * (index.m ?? 16)) {
        throw new KnowledgeGraphConfigurationError(
          'pgvector option "efConstruction" must be at least twice "m".',
        );
      }
      return;
    case 'ivfflat':
      assertInteger(index.lists, 'lists', 1, 32_768);
      assertInteger(index.probes, 'probes', 1, 32_768);
      assertInteger(
        index.buildAfterRows,
        'buildAfterRows',
        1,
        Number.MAX_SAFE_INTEGER,
      );
      return;
    default:
      throw new KnowledgeGraphConfigurationError(
        'pgvector index type must be "none", "hnsw" or "ivfflat".',
      );
  }
}

/** `auto` usa `halfvec` solo cuando `vector` no puede indexarse. */
export function resolveColumnType(
  requested: PgVectorColumnType | 'auto',
  index: PgVectorIndexOptions,
  dimensions: number,
): PgVectorColumnType {
  const type =
    requested !== 'auto'
      ? requested
      : index.type !== 'none' && dimensions > MAX_INDEXED_DIMENSIONS.vector
        ? 'halfvec'
        : 'vector';
  if (index.type !== 'none' && dimensions > MAX_INDEXED_DIMENSIONS[type]) {
    throw new KnowledgeGraphConfigurationError(
      `pgvector cannot index ${String(dimensions)} dimensions with "${type}" (maximum ${String(MAX_INDEXED_DIMENSIONS[type])}). ` +
        (type === 'vector' && dimensions <= MAX_INDEXED_DIMENSIONS.halfvec
          ? 'Use columnType "halfvec" or "auto", or disable the index with { type: "none" }.'
          : 'Disable the index with { type: "none" } to use exact search.'),
      { context: { dimensions, columnType: type, index: index.type } },
    );
  }
  return type;
}

export const DISTANCE_OPERATORS: Readonly<
  Record<VectorDistanceMetric, string>
> = { cosine: '<=>', dot: '<#>', euclidean: '<->' };

const OPERATOR_CLASS_SUFFIX: Readonly<Record<VectorDistanceMetric, string>> = {
  cosine: 'cosine_ops',
  dot: 'ip_ops',
  euclidean: 'l2_ops',
};

export function createIndexSql(
  index: PgVectorHnswIndex | PgVectorIvfflatIndex,
  target: {
    readonly name: string;
    readonly table: string;
    readonly extensionSchema: string;
    readonly columnType: PgVectorColumnType;
    readonly metric: VectorDistanceMetric;
  },
): string {
  const operatorClass = `${target.extensionSchema}.${target.columnType}_${OPERATOR_CLASS_SUFFIX[target.metric]}`;
  const parameters =
    index.type === 'hnsw'
      ? `m = ${String(index.m ?? 16)}, ef_construction = ${String(index.efConstruction ?? 64)}`
      : `lists = ${String(ivfflatLists(index))}`;
  return `CREATE INDEX IF NOT EXISTS ${target.name} ON ${target.table} USING ${index.type} (embedding ${operatorClass}) WITH (${parameters})`;
}

/** Convierte la distancia del operador en un `score` donde mayor es más similar. */
export function distanceToScore(
  metric: VectorDistanceMetric,
  distance: number,
): number {
  switch (metric) {
    case 'cosine':
      // La distancia coseno con un vector nulo es NaN; el contrato la puntúa con 0.
      return Number.isNaN(distance)
        ? 0
        : Math.max(-1, Math.min(1, 1 - distance));
    case 'dot':
      return distance === 0 ? 0 : -distance;
    case 'euclidean':
      return 1 / (1 + distance);
    default: {
      const _exhaustive: never = metric;
      return _exhaustive;
    }
  }
}
