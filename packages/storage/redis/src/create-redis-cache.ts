import {
  assertCacheTtlCapability,
  KnowledgeGraphCancelledError,
  resolveCacheNamespace,
  type CacheProvider,
  type CacheSetManyEntry,
  type CacheValue,
  type ProcessingContext,
  type ProviderLogger,
  type SecretRef,
} from '@caeher/knowledge-graph-contracts';

import { decodeCacheValue, encodeCacheValue } from './encode-value.js';
import { createRedisConnection, type RedisClientLike } from './redis-client.js';
import {
  DELETE_SCRIPT,
  GET_MANY_SCRIPT,
  INVALIDATE_SCRIPT,
  SET_SCRIPT,
} from './scripts.js';

export interface RedisCacheOptions {
  /** Conexión propia, por ejemplo `redis://localhost:6379`. */
  readonly url?: string | undefined;
  /** Contraseña de la conexión propia, si no se incluye en la URL. */
  readonly password?: SecretRef | undefined;
  /** Cliente ya conectado de la aplicación; no se cierra en `dispose()`. */
  readonly client?: RedisClientLike | undefined;
  readonly name?: string | undefined;
  /** Prefijo de todas las claves. Por defecto, `knowledge-graph`. */
  readonly prefix?: string | undefined;
  /** Caducidad de las entradas que no indican la suya. Por defecto, ninguna. */
  readonly defaultTtlMs?: number | undefined;
  /** Espera máxima antes de continuar sin caché. Por defecto, 2 000 ms. */
  readonly timeoutMs?: number | undefined;
}

type Retraction = () => Promise<unknown>;

const KEYS_PER_CALL = 500;

/**
 * Caché compartida en Redis. Si el servidor falla, las lecturas no encuentran nada y las
 * escrituras se omiten: la librería recalcula y el incidente queda registrado.
 */
export function createRedisCache(options: RedisCacheOptions): CacheProvider {
  const prefix = options.prefix ?? 'knowledge-graph';
  const connection = createRedisConnection({
    url: options.url,
    password: options.password,
    client: options.client,
    timeoutMs: options.timeoutMs ?? 2_000,
  });
  /**
   * Eliminaciones que no llegaron a Redis. Se repiten antes de volver a leer para no servir
   * una entrada que ya se había invalidado.
   */
  const retractions = new Map<string, Retraction>();
  let available = true;

  const segment = encodeURIComponent;
  const workspaceBase = (ctx: ProcessingContext): string =>
    `{${segment(prefix)}:${segment(ctx.workspace.root)}}`;
  const entryKey = (
    ctx: ProcessingContext,
    namespace: string,
    key: string,
  ): string => `${workspaceBase(ctx)}:e:${segment(namespace)}:${segment(key)}`;
  const tagBase = (ctx: ProcessingContext): string =>
    `${workspaceBase(ctx)}:t:`;
  /** Cada etiqueta se indexa en su namespace y en el conjunto de todos ellos. */
  const tagName = (namespace: string | undefined, tag: string): string =>
    namespace === undefined
      ? `all:${segment(tag)}`
      : `ns:${segment(namespace)}:${segment(tag)}`;

  const runScript = (
    script: string,
    keys: readonly string[],
    args: readonly string[],
  ): Promise<unknown> =>
    connection.command(['EVAL', script, String(keys.length), ...keys, ...args]);

  async function attempt<T>(
    logger: ProviderLogger,
    operation: string,
    run: () => Promise<T>,
    fallback: T,
  ): Promise<T> {
    try {
      for (const [id, retract] of [...retractions]) {
        await retract();
        retractions.delete(id);
      }
      const result = await run();
      if (!available) {
        available = true;
        logger.info('redis cache is available again');
      }
      return result;
    } catch (error) {
      // Un solo aviso por incidente: cada etapa hace muchas operaciones de caché.
      const log = available ? logger.warn : logger.debug;
      available = false;
      log.call(logger, 'redis cache is unavailable; continuing without it', {
        operation,
        error: error instanceof Error ? error.message : String(error),
      });
      return fallback;
    }
  }

  /** Elimina ahora o, si Redis no responde, antes de la siguiente operación. */
  async function retract(
    logger: ProviderLogger,
    operation: string,
    id: string,
    run: Retraction,
  ): Promise<void> {
    retractions.set(id, run);
    await attempt(logger, operation, async () => undefined, undefined);
  }

  const deleteEntries = (
    ctx: ProcessingContext,
    keys: readonly string[],
  ): Promise<unknown> => runScript(DELETE_SCRIPT, keys, [tagBase(ctx)]);

  async function readMany(
    keys: readonly string[],
  ): Promise<(CacheValue | undefined)[]> {
    const values: (CacheValue | undefined)[] = [];
    for (let start = 0; start < keys.length; start += KEYS_PER_CALL) {
      const found = (await runScript(
        GET_MANY_SCRIPT,
        keys.slice(start, start + KEYS_PER_CALL),
        [],
      )) as readonly (string | null)[];
      for (const value of found) {
        values.push(value === null ? undefined : decodeCacheValue(value));
      }
    }
    return values;
  }

  async function write(
    { key, value, options: entry }: CacheSetManyEntry,
    ctx: ProcessingContext,
  ): Promise<void> {
    const namespace = resolveCacheNamespace(entry);
    const ttlMs = entry?.ttlMs ?? options.defaultTtlMs;
    assertCacheTtlCapability(provider, ttlMs);
    const target = entryKey(ctx, namespace, key);
    const tags = [...new Set(entry?.tags ?? [])].flatMap((tag) => [
      tagName(namespace, tag),
      tagName(undefined, tag),
    ]);
    const args = [
      tagBase(ctx),
      encodeCacheValue(value),
      JSON.stringify(tags),
      ttlMs === undefined ? '' : String(Math.ceil(ttlMs)),
    ];
    const written = await attempt(
      ctx.logger,
      'set',
      async () => {
        await runScript(SET_SCRIPT, [target], args);
        return true;
      },
      false,
    );
    if (!written) {
      // El valor anterior ya no es válido.
      retractions.set(target, () => deleteEntries(ctx, [target]));
    }
  }

  function throwIfAborted(ctx: ProcessingContext): void {
    if (ctx.signal.aborted) {
      throw new KnowledgeGraphCancelledError('Cache operation was cancelled.', {
        cause: ctx.signal.reason,
      });
    }
  }

  const provider: CacheProvider = {
    name: options.name ?? 'redis-cache',
    version: '0.0.0',
    kind: 'cache',
    execution: 'remote',
    capabilities: ['ttl', 'namespaces'],

    async initialize({ logger }) {
      await attempt(
        logger,
        'connect',
        () => connection.command(['PING']),
        undefined,
      );
    },

    async healthCheck() {
      try {
        await connection.command(['PING']);
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          message: `Redis is unavailable: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
    },

    dispose: () => connection.close(),

    async get(key, getOptions, ctx) {
      const [value] = await provider.getMany([key], getOptions, ctx);
      return value;
    },

    async set(key, value, setOptions, ctx) {
      throwIfAborted(ctx);
      await write({ key, value, options: setOptions }, ctx);
    },

    async getMany(keys, getOptions, ctx) {
      throwIfAborted(ctx);
      const namespace = resolveCacheNamespace(getOptions);
      const targets = keys.map((key) => entryKey(ctx, namespace, key));
      return attempt<(CacheValue | undefined)[]>(
        ctx.logger,
        'get',
        () => readMany(targets),
        keys.map(() => undefined),
      );
    },

    async setMany(entries, ctx) {
      throwIfAborted(ctx);
      // En orden: si una clave se repite, prevalece la última.
      for (const entry of entries) {
        await write(entry, ctx);
      }
    },

    async delete(keys, deleteOptions, ctx) {
      throwIfAborted(ctx);
      const namespace = resolveCacheNamespace(deleteOptions);
      const targets = keys.map((key) => entryKey(ctx, namespace, key));
      for (let start = 0; start < targets.length; start += KEYS_PER_CALL) {
        const batch = targets.slice(start, start + KEYS_PER_CALL);
        await retract(ctx.logger, 'delete', JSON.stringify(batch), () =>
          deleteEntries(ctx, batch),
        );
      }
    },

    async invalidateByTags(tags, invalidateOptions, ctx) {
      throwIfAborted(ctx);
      const base = tagBase(ctx);
      for (const tag of new Set(tags)) {
        const name = tagName(invalidateOptions?.namespace, tag);
        await retract(ctx.logger, 'invalidate', `${base}${name}`, async () => {
          let removed: unknown;
          do {
            removed = await runScript(
              INVALIDATE_SCRIPT,
              [`${base}${name}`],
              [base, name, String(KEYS_PER_CALL)],
            );
          } while (removed !== 0);
        });
      }
    },
  };

  return provider;
}
