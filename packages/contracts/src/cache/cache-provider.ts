import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';
import type {
  CacheDeleteOptions,
  CacheGetOptions,
  CacheInvalidateByTagsOptions,
  CacheKey,
  CacheLimits,
  CacheSetManyEntry,
  CacheSetOptions,
  CacheValue,
} from './cache-types.js';

/**
 * Contrato portable de caché para resultados costosos (embeddings, extracciones LLM, etc.).
 * Todas las operaciones reciben {@link ProcessingContext} para aislar datos por espacio de
 * trabajo (`workspace.root`).
 */
export interface CacheProvider extends Provider<'cache'> {
  /**
   * Límites declarados (`maxEntries`, `maxApproximateBytes`) cuando el motor los aplica.
   */
  readonly cacheLimits?: CacheLimits | undefined;

  get(
    key: CacheKey,
    options: CacheGetOptions | undefined,
    ctx: ProcessingContext,
  ): Promise<CacheValue | undefined>;

  set(
    key: CacheKey,
    value: CacheValue,
    options: CacheSetOptions | undefined,
    ctx: ProcessingContext,
  ): Promise<void>;

  getMany(
    keys: readonly CacheKey[],
    options: CacheGetOptions | undefined,
    ctx: ProcessingContext,
  ): Promise<readonly (CacheValue | undefined)[]>;

  setMany(
    entries: readonly CacheSetManyEntry[],
    ctx: ProcessingContext,
  ): Promise<void>;

  delete(
    keys: readonly CacheKey[],
    options: CacheDeleteOptions | undefined,
    ctx: ProcessingContext,
  ): Promise<void>;

  /**
   * Elimina todas las entradas que incluyen al menos una de las etiquetas indicadas.
   */
  invalidateByTags(
    tags: readonly string[],
    options: CacheInvalidateByTagsOptions | undefined,
    ctx: ProcessingContext,
  ): Promise<void>;
}
