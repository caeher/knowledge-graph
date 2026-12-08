import {
  KnowledgeGraphConfigurationError,
  type AnalyticsProvider,
  type CommunityProvider,
  type GraphLayout,
  type LayoutInput,
  type LayoutProgress,
  type LayoutProvider,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import {
  buffersOf,
  packInput,
  packLayout,
  unpackLayout,
  type PackableGraph,
} from './pack-graph.js';
import type { PackedProgress, WorkerMethod } from './protocol.js';
import {
  Pool,
  WorkersUnavailableError,
  type WorkerPool,
  type WorkerReply,
  type WorkerToken,
} from './worker-pool.js';
import type { WorkerProvider } from './worker.js';

export interface RunInWorkerOptions {
  readonly pool: WorkerPool;
}

interface StepSession {
  readonly id: number;
  worker: WorkerToken | undefined;
}

let lastSession = 0;

function unexpected({ response }: WorkerReply): never {
  throw new Error(`Unexpected worker response "${response.type}".`);
}

/**
 * Devuelve el mismo provider, con sus cálculos en un worker. El original se queda como
 * alternativa: si no hay workers, calcula él en el hilo principal y se avisa.
 */
export function runInWorker<P extends WorkerProvider>(
  provider: P,
  { pool }: RunInWorkerOptions,
): P {
  if (!(pool instanceof Pool)) {
    throw new KnowledgeGraphConfigurationError(
      'runInWorker() needs a pool made with createWorkerPool().',
    );
  }
  let warned = false;

  const withFallback = async <T>(
    ctx: ProcessingContext,
    remote: () => Promise<T>,
    local: () => Promise<T>,
  ): Promise<T> => {
    try {
      return await remote();
    } catch (error) {
      if (!(error instanceof WorkersUnavailableError)) {
        throw error;
      }
      if (!warned) {
        warned = true;
        ctx.logger.warn(
          `Workers are not available, so "${provider.name}" runs on the main thread: ${error.message}`,
        );
      }
      return local();
    }
  };

  const describe = (method: WorkerMethod, ctx: ProcessingContext) => ({
    provider: `${provider.kind}/${provider.name}`,
    version: provider.version,
    method,
    workspaceRoot: ctx.workspace.root,
    executionId: ctx.executionId,
  });

  const call = (
    method: WorkerMethod,
    input: PackableGraph,
    ctx: ProcessingContext,
    options?: unknown,
  ): Promise<WorkerReply> =>
    pool.execute({
      ctx,
      createRequest: () => {
        const packed = packInput(input);
        return {
          request: { ...describe(method, ctx), input: packed, options },
          transfer: buffersOf(packed),
        };
      },
    });

  switch (provider.kind) {
    case 'analytics': {
      const local = provider as AnalyticsProvider;
      const remote: AnalyticsProvider = {
        ...local,
        run: (input, ctx, options) =>
          withFallback(
            ctx,
            async () => {
              const reply = await call('run', input, ctx, options);
              return reply.response.type === 'result'
                ? (reply.response.value as Awaited<
                    ReturnType<AnalyticsProvider['run']>
                  >)
                : unexpected(reply);
            },
            () => local.run(input, ctx, options),
          ),
      };
      return remote as P;
    }
    case 'community': {
      const local = provider as CommunityProvider;
      const remote: CommunityProvider = {
        ...local,
        detect: (input, ctx) =>
          withFallback(
            ctx,
            async () => {
              const reply = await call('detect', input, ctx);
              return reply.response.type === 'result'
                ? (reply.response.value as Awaited<
                    ReturnType<CommunityProvider['detect']>
                  >)
                : unexpected(reply);
            },
            () => local.detect(input, ctx),
          ),
      };
      return remote as P;
    }
    case 'layout':
      return createRemoteLayout(provider as LayoutProvider) as P;
    default: {
      const _exhaustive: never = provider;
      throw new KnowledgeGraphConfigurationError(
        `Providers of kind "${(_exhaustive as WorkerProvider).kind}" cannot run in a worker.`,
      );
    }
  }

  function createRemoteLayout(local: LayoutProvider): LayoutProvider {
    const sessions = new WeakMap<LayoutInput, StepSession>();
    const tokens = new WeakMap<LayoutProgress, number>();

    const step = async (
      input: LayoutInput,
      ctx: ProcessingContext,
      progress: LayoutProgress | undefined,
    ): Promise<LayoutProgress> => {
      let session = sessions.get(input);
      if (session === undefined) {
        lastSession += 1;
        session = { id: lastSession, worker: undefined };
        sessions.set(input, session);
      }
      const current = session;
      const send = (complete: boolean): Promise<WorkerReply> =>
        (pool as Pool).execute({
          ctx,
          preferred: current.worker,
          createRequest: (worker) => {
            const token =
              complete || worker !== current.worker || progress === undefined
                ? undefined
                : tokens.get(progress);
            const base = { ...describe('step', ctx), session: current.id };
            if (token !== undefined) {
              return { request: { ...base, progress: token }, transfer: [] };
            }
            const packed = packInput(input);
            let state: PackedProgress | undefined;
            if (progress !== undefined) {
              const { layout, ...rest } = progress;
              state = { layout: packLayout(layout), rest };
            }
            return {
              request: { ...base, input: packed, progress: state },
              transfer: [...buffersOf(packed), ...buffersOf(state)],
            };
          },
        });
      let reply = await send(false);
      if (reply.response.type === 'missing') {
        reply = await send(true);
      }
      if (reply.response.type !== 'progress') {
        return unexpected(reply);
      }
      const { token, progress: packed } = reply.response;
      current.worker = reply.worker;
      const next = {
        ...packed.rest,
        layout: unpackLayout(packed.layout),
      } as LayoutProgress;
      tokens.set(next, token);
      return next;
    };

    return {
      ...local,
      compute: (input, ctx) =>
        withFallback<GraphLayout>(
          ctx,
          async () => {
            const reply = await call('compute', input, ctx);
            return reply.response.type === 'layout'
              ? unpackLayout(reply.response.layout)
              : unexpected(reply);
          },
          () => local.compute(input, ctx),
        ),
      step: (input, ctx, progress) =>
        // Ya no queda nada que calcular: responde el original, sin viaje.
        progress?.done === true || progress?.cancelled === true
          ? local.step(input, ctx, progress)
          : withFallback(
              ctx,
              () => step(input, ctx, progress),
              () => local.step(input, ctx, progress),
            ),
    };
  }
}
