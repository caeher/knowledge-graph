import {
  KnowledgeGraphCancelledError,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphValidationError,
  resolveEmbeddingProviderLimits,
  withEmbedSignal,
  type EmbeddingEmbedInput,
  type EmbeddingEmbedOptions,
  type EmbeddingEmbedResult,
  type EmbeddingProvider,
  type ProcessingContext,
  type ProviderContext,
  type ProviderHealthCheckResult,
} from '@caeher/knowledge-graph-contracts';

import { prepareEmbeddingText } from './embedding-text.js';
import { createTransformersJsEmbeddingRuntime } from './create-transformers-js-runtime.js';
import type {
  TransformersEmbeddingOptions,
  TransformersEmbeddingRuntime,
} from './transformers-embedding-types.js';

function chunkArray<T>(
  items: readonly T[],
  size: number,
): readonly (readonly T[])[] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size));
  }
  return batches;
}

export function createTransformersEmbeddingProvider(
  options: TransformersEmbeddingOptions,
): EmbeddingProvider {
  const providerName = options.name ?? 'transformers';
  const providerVersion = options.version ?? '0.0.0';
  const space = options.embeddingVectorSpace;
  const allowModelDownload = options.allowModelDownload ?? false;
  /** Un runtime cargado solo sirve para su modelo; el inyectado recibe el modelo. */
  const loaded = new Map<string, Promise<TransformersEmbeddingRuntime>>();

  async function resolveRuntime(
    model: string,
  ): Promise<TransformersEmbeddingRuntime> {
    if (options.runtime !== undefined) {
      return options.runtime;
    }
    if (!allowModelDownload) {
      throw new KnowledgeGraphConfigurationError(
        'Transformers embedding runtime is not configured. Inject `runtime` or set allowModelDownload: true before initialize.',
        { context: { provider: providerName, model } },
      );
    }
    let pending = loaded.get(model);
    if (pending === undefined) {
      pending = createTransformersJsEmbeddingRuntime({
        model,
        allowModelDownload: true,
        normalize: space.normalization !== 'none',
        lengthPolicy: options.lengthPolicy,
      });
      loaded.set(model, pending);
      // Una carga fallida se puede reintentar.
      pending.catch(() => loaded.delete(model));
    }
    return pending;
  }

  function assertVectorDimensions(
    vectors: readonly (readonly number[])[],
  ): void {
    for (const vector of vectors) {
      if (vector.length !== space.dimensions) {
        throw new KnowledgeGraphValidationError([
          {
            path: 'embedding.vector',
            reason: `Expected dimension ${String(space.dimensions)}, received ${String(vector.length)}.`,
          },
        ]);
      }
    }
  }

  const provider: EmbeddingProvider = {
    name: providerName,
    version: providerVersion,
    kind: 'embedding',
    execution: 'local',
    capabilities: ['batch'],
    embeddingVectorSpace: space,
    defaultModel: options.defaultModel ?? space.model,
    ...(options.maxBatchSize !== undefined
      ? { maxBatchSize: options.maxBatchSize }
      : {}),

    async initialize(_context: ProviderContext): Promise<void> {
      void _context;
      const model = options.defaultModel ?? space.model;
      await resolveRuntime(model);
    },

    async healthCheck(
      _context: ProviderContext,
    ): Promise<ProviderHealthCheckResult> {
      void _context;
      if (options.runtime !== undefined || loaded.size > 0) {
        return { ok: true };
      }
      if (!allowModelDownload) {
        return {
          ok: false,
          message:
            'No runtime configured and allowModelDownload is false. Call initialize after injecting runtime or enabling downloads.',
        };
      }
      return { ok: true, message: 'Runtime will load on initialize.' };
    },

    async dispose(): Promise<void> {
      const runtimes = await Promise.allSettled(loaded.values());
      loaded.clear();
      for (const result of runtimes) {
        if (result.status === 'fulfilled') {
          await result.value.dispose?.();
        }
      }
      await options.runtime?.dispose?.();
    },

    async embed(
      input: EmbeddingEmbedInput,
      ctx: ProcessingContext,
      embedOptions?: EmbeddingEmbedOptions | undefined,
    ): Promise<EmbeddingEmbedResult> {
      const model = input.model ?? options.defaultModel ?? space.model;
      const activeRuntime = await resolveRuntime(model);
      const prepared = input.items.map((item) =>
        prepareEmbeddingText(item.text, item.kind, options),
      );
      const { maxBatchSize } = resolveEmbeddingProviderLimits(
        options,
        prepared.length || 1,
      );
      const batches = chunkArray(prepared, maxBatchSize);
      const vectors: (readonly number[])[] = [];
      const { signal } = withEmbedSignal(ctx, embedOptions);

      for (const batch of batches) {
        if (signal.aborted) {
          throw new KnowledgeGraphCancelledError('Embedding was cancelled.');
        }
        const batchVectors = await activeRuntime.embed({
          model,
          texts: batch,
          signal,
        });
        if (batchVectors.length !== batch.length) {
          throw new KnowledgeGraphConfigurationError(
            'Transformers runtime returned unexpected batch size.',
            {
              context: {
                expected: batch.length,
                received: batchVectors.length,
              },
            },
          );
        }
        for (const vector of batchVectors) {
          vectors.push(vector);
        }
      }

      assertVectorDimensions(vectors);
      return { model, vectors };
    },
  };

  return provider;
}
