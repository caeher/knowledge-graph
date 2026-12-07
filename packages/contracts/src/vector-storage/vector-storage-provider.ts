import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';
import type { VectorFilter } from './vector-storage-filter.js';
import type {
  VectorCollectionSpec,
  VectorCountQuery,
  VectorListQuery,
  VectorQuery,
  VectorRecord,
  VectorStorageLimits,
  VectorMatch,
  VectorStoredRecord,
  VectorStoragePage,
} from './vector-storage-types.js';

/**
 * Contrato portable de almacenamiento vectorial. Todas las operaciones reciben
 * {@link ProcessingContext} para aislar datos por espacio de trabajo (`workspace.root`).
 */
export interface VectorStorageProvider extends Provider<'vector-storage'> {
  /**
   * Métricas admitidas, operadores de filtro y dimensión máxima declarados por el motor.
   */
  readonly vectorStorageLimits?: VectorStorageLimits | undefined;

  ensureCollection(
    spec: VectorCollectionSpec,
    ctx: ProcessingContext,
  ): Promise<void>;

  /** Especificaciones de las colecciones del workspace; opcional para el motor. */
  listCollections?(
    ctx: ProcessingContext,
  ): Promise<readonly VectorCollectionSpec[]>;

  dropCollection(collection: string, ctx: ProcessingContext): Promise<void>;

  upsert(
    collection: string,
    records: readonly VectorRecord[],
    ctx: ProcessingContext,
  ): Promise<void>;

  get(
    collection: string,
    ids: readonly string[],
    ctx: ProcessingContext,
  ): Promise<readonly (VectorStoredRecord | undefined)[]>;

  delete(
    collection: string,
    ids: readonly string[],
    ctx: ProcessingContext,
  ): Promise<void>;

  deleteByFilter(
    collection: string,
    filter: VectorFilter,
    ctx: ProcessingContext,
  ): Promise<void>;

  query(
    collection: string,
    query: VectorQuery,
    ctx: ProcessingContext,
  ): Promise<readonly VectorMatch[]>;

  count(
    collection: string,
    query: VectorCountQuery | undefined,
    ctx: ProcessingContext,
  ): Promise<number>;

  list(
    collection: string,
    query: VectorListQuery,
    ctx: ProcessingContext,
  ): Promise<VectorStoragePage<VectorStoredRecord>>;
}
