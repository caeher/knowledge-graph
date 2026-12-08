import {
  KnowledgeGraphConfigurationError,
  type AnalyticsProvider,
  type CommunityProvider,
  type LayoutInput,
  type LayoutProgress,
  type LayoutProvider,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import {
  buffersOf,
  packLayout,
  unpackInput,
  unpackLayout,
} from './pack-graph.js';
import {
  packError,
  type LogLevel,
  type PackedProgress,
  type WorkerRequest,
  type WorkerResponse,
} from './protocol.js';

// Cada layout amplía la entrada y el progreso a su manera.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyLayoutProvider = LayoutProvider<any, any>;
export type WorkerProvider =
  AnalyticsProvider | CommunityProvider | AnyLayoutProvider;

interface Port {
  postMessage(message: WorkerResponse, transfer: ArrayBuffer[]): void;
  listen(listener: (request: WorkerRequest) => void): void;
}

/** Un `import` de `node:worker_threads` impediría empaquetar este módulo para el navegador. */
function connect(): Port {
  const parentPort = (
    globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string,
        ) => typeof import('node:worker_threads') | undefined;
      };
    }
  ).process?.getBuiltinModule?.('node:worker_threads')?.parentPort;
  if (parentPort !== undefined && parentPort !== null) {
    return {
      postMessage: (message, transfer) => {
        parentPort.postMessage(message, transfer);
      },
      listen: (listener) => {
        parentPort.on('message', listener);
      },
    };
  }
  const scope = globalThis as unknown as {
    postMessage?: (message: unknown, transfer: ArrayBuffer[]) => void;
    addEventListener?: (
      type: 'message',
      listener: (event: { readonly data: WorkerRequest }) => void,
    ) => void;
    document?: unknown;
  };
  if (
    scope.postMessage === undefined ||
    scope.addEventListener === undefined ||
    scope.document !== undefined
  ) {
    throw new KnowledgeGraphConfigurationError(
      'serveProviders() must be called from a worker.',
    );
  }
  return {
    postMessage: (message, transfer) => {
      scope.postMessage!(message, transfer);
    },
    listen: (listener) => {
      scope.addEventListener!('message', ({ data }) => {
        listener(data);
      });
    },
  };
}

interface Session {
  readonly input: LayoutInput;
  token: number;
  progress?: LayoutProgress;
}

/** Entradas de `step` que guarda cada worker, para no enviar el grafo en cada paso. */
const MAX_SESSIONS = 4;

/**
 * Atiende desde un worker las llamadas de `runInWorker`. Los providers deben crearse con las
 * mismas opciones que en el hilo principal.
 */
export function serveProviders(providers: readonly WorkerProvider[]): void {
  const port = connect();
  const registry = new Map(
    providers.map((provider) => [
      `${provider.kind}/${provider.name}`,
      provider,
    ]),
  );
  const sessions = new Map<number, Session>();
  // Cancelar termina el worker, así que aquí la señal nunca se activa.
  const { signal } = new AbortController();
  let lastToken = 0;

  const resolve = ({ provider: key, version }: WorkerRequest) => {
    const provider = registry.get(key);
    if (provider === undefined) {
      throw new KnowledgeGraphConfigurationError(
        `The worker does not serve "${key}". Available: ${[...registry.keys()].join(', ') || 'none'}.`,
      );
    }
    if (provider.version !== version) {
      throw new KnowledgeGraphConfigurationError(
        `The worker serves "${key}" ${provider.version}, but the main thread uses ${version}.`,
      );
    }
    return provider;
  };

  const step = async (
    provider: AnyLayoutProvider,
    request: WorkerRequest,
    ctx: ProcessingContext,
  ): Promise<WorkerResponse> => {
    const { id, input, session: key = 0, progress: from } = request;
    let session = sessions.get(key);
    if (input !== undefined) {
      session = { input: unpackInput(input) as LayoutInput, token: 0 };
    }
    if (
      session === undefined ||
      (typeof from === 'number' && from !== session.token)
    ) {
      return { type: 'missing', id };
    }
    // La sesión usada más recientemente queda al final.
    sessions.delete(key);
    sessions.set(key, session);
    if (sessions.size > MAX_SESSIONS) {
      sessions.delete(sessions.keys().next().value!);
    }
    const state =
      typeof from === 'object'
        ? { ...from.rest, layout: unpackLayout(from.layout) }
        : from === undefined
          ? undefined
          : session.progress;
    const next = (await provider.step(
      session.input,
      ctx,
      state,
    )) as LayoutProgress;
    lastToken += 1;
    session.token = lastToken;
    session.progress = next;
    const { layout, ...rest } = next;
    const progress: PackedProgress = { layout: packLayout(layout), rest };
    return { type: 'progress', id, token: lastToken, progress };
  };

  const handle = async (request: WorkerRequest): Promise<WorkerResponse> => {
    const { id, method, input, options } = request;
    const log =
      (level: LogLevel) =>
      (message: string, context?: unknown): void => {
        port.postMessage({ type: 'log', id, level, message, context }, []);
      };
    const ctx: ProcessingContext = {
      signal,
      workspace: { root: request.workspaceRoot },
      executionId: request.executionId,
      logger: {
        debug: log('debug'),
        info: log('info'),
        warn: log('warn'),
        error: log('error'),
      },
    };
    const provider = resolve(request);
    switch (method) {
      case 'run':
        return {
          type: 'result',
          id,
          value: await (provider as AnalyticsProvider).run(
            unpackInput(input!) as Parameters<AnalyticsProvider['run']>[0],
            ctx,
            options as Parameters<AnalyticsProvider['run']>[2],
          ),
        };
      case 'detect':
        return {
          type: 'result',
          id,
          value: await (provider as CommunityProvider).detect(
            unpackInput(input!),
            ctx,
          ),
        };
      case 'compute':
        return {
          type: 'layout',
          id,
          layout: packLayout(
            await (provider as AnyLayoutProvider).compute(
              unpackInput(input!),
              ctx,
            ),
          ),
        };
      case 'step':
        return step(provider as AnyLayoutProvider, request, ctx);
      default: {
        const _exhaustive: never = method;
        return _exhaustive;
      }
    }
  };

  port.listen((request) => {
    void (async () => {
      try {
        const response = await handle(request);
        port.postMessage(
          response,
          response.type === 'layout'
            ? buffersOf(response.layout)
            : response.type === 'progress'
              ? buffersOf(response.progress)
              : [],
        );
      } catch (error) {
        port.postMessage(
          { type: 'error', id: request.id, error: packError(error) },
          [],
        );
      }
    })();
  });
  port.postMessage({ type: 'ready' }, []);
}
