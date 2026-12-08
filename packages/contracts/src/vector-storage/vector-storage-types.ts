import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

import type { EmbeddingNormalization } from '../embedding-vector-space.js';
import type {
  VectorFilter,
  VectorFilterLeafOperator,
} from './vector-storage-filter.js';

/** Métrica de distancia o similitud declarada por colección. */
export type VectorDistanceMetric = 'cosine' | 'dot' | 'euclidean';

export type VectorStorageConsistencyLevel =
  'eventual' | 'read-your-writes' | 'strong';

/** Espacio vectorial fijado al crear una colección. */
export interface VectorCollectionVectorSpace {
  readonly model: string;
  readonly dimensions: number;
  readonly metric: VectorDistanceMetric;
  readonly normalization: EmbeddingNormalization;
}

export interface VectorCollectionSpec {
  readonly name: string;
  readonly vectorSpace: VectorCollectionVectorSpace;
}

export interface VectorRecord {
  readonly id: string;
  readonly vector: readonly number[];
  readonly metadata?: JsonObject | undefined;
}

export interface VectorStoredRecord {
  readonly id: string;
  readonly vector: readonly number[];
  readonly metadata: JsonObject;
}

export interface VectorQuery {
  readonly vector: readonly number[];
  readonly limit: number;
  readonly filter?: VectorFilter | undefined;
  readonly minScore?: number | undefined;
  readonly includeVectors?: boolean | undefined;
}

export interface VectorMatch {
  readonly id: string;
  readonly score: number;
  readonly metadata?: JsonObject | undefined;
  readonly vector?: readonly number[] | undefined;
}

export interface VectorCountQuery {
  readonly filter?: VectorFilter | undefined;
}

/**
 * El orden es estable pero propio de cada motor, y el cursor es opaco. Borrar registros
 * entre dos páginas puede hacer que se omitan otros: conviene reunirlos y borrar al final.
 */
export interface VectorListQuery {
  readonly filter?: VectorFilter | undefined;
  readonly cursor?: string | undefined;
  readonly limit: number;
}

export interface VectorStoragePage<T> {
  readonly items: readonly T[];
  readonly nextCursor?: string | undefined;
}

/**
 * Límites y operadores declarados por un {@link VectorStorageProvider}.
 * Obligatorio para validar métricas y filtros en tiempo de ejecución.
 */
export interface VectorStorageLimits {
  readonly maxDimensions?: number | undefined;
  readonly supportedMetrics: readonly VectorDistanceMetric[];
  readonly supportedFilterOperators: readonly VectorFilterLeafOperator[];
}
