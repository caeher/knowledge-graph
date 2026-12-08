import {
  KnowledgeGraphConfigurationError,
  KnowledgeGraphTimeoutError,
  type SecretRef,
} from '@caeher/knowledge-graph-contracts';
import { createClient } from 'redis';

/** Cliente de la aplicación: `redis` expone `sendCommand` e `ioredis`, `call`. */
export type RedisClientLike =
  | { sendCommand(args: string[]): Promise<unknown> }
  | { call(command: string, ...args: string[]): Promise<unknown> };

export interface RedisConnectionOptions {
  readonly url?: string | undefined;
  readonly password?: SecretRef | undefined;
  readonly client?: RedisClientLike | undefined;
  /** Espera máxima de cada comando y de la primera conexión. */
  readonly timeoutMs: number;
}

export interface RedisConnection {
  command(args: readonly string[]): Promise<unknown>;
  close(): Promise<void>;
}

async function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(
            new KnowledgeGraphTimeoutError(
              `Redis did not respond within ${String(timeoutMs)} ms.`,
            ),
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Conexión propia, que se abre con el primer comando. */
function createOwnConnection(
  url: string,
  options: RedisConnectionOptions,
): RedisConnection {
  const open = async () => {
    const password = await options.password?.resolve();
    const client = createClient({
      url,
      ...(password === undefined ? {} : { password }),
      // Sin conexión, los comandos fallan enseguida en lugar de acumularse.
      disableOfflineQueue: true,
      socket: {
        connectTimeout: options.timeoutMs,
        reconnectStrategy: (retries) => Math.min(100 * 2 ** retries, 5_000),
      },
    });
    // Los errores llegan también a cada comando; sin listener terminarían el proceso.
    client.on('error', () => undefined);
    const connected = client.connect();
    connected.catch(() => undefined);
    return { client, connected };
  };
  let opening: ReturnType<typeof open> | undefined;
  let firstAttempt: Promise<unknown> | undefined;

  return {
    async command(args) {
      opening ??= open();
      const { client, connected } = await opening.catch((error: unknown) => {
        opening = undefined;
        throw error;
      });
      if (!client.isReady) {
        // Solo la primera vez se espera: después, la reconexión sigue en segundo plano.
        firstAttempt ??= withTimeout(connected, options.timeoutMs).catch(
          () => undefined,
        );
        await firstAttempt;
      }
      return withTimeout(client.sendCommand([...args]), options.timeoutMs);
    },
    async close() {
      const opened = await opening?.catch(() => undefined);
      if (opened?.client.isOpen) {
        opened.client.destroy();
      }
    },
  };
}

export function createRedisConnection(
  options: RedisConnectionOptions,
): RedisConnection {
  const { client, url, timeoutMs } = options;
  if (client === undefined) {
    if (url === undefined) {
      throw new KnowledgeGraphConfigurationError(
        'Redis cache requires a client or a url.',
      );
    }
    return createOwnConnection(url, options);
  }
  return {
    command: (args) => {
      const [command = '', ...rest] = args;
      return withTimeout(
        'call' in client
          ? client.call(command, ...rest)
          : client.sendCommand([...args]),
        timeoutMs,
      );
    },
    // El cliente recibido pertenece a la aplicación.
    close: async () => undefined,
  };
}
