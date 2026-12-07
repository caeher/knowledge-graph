import {
  KnowledgeGraphConfigurationError,
  resolveEmbeddingProviderLimits,
  type EmbeddingEmbedInput,
  type EmbeddingEmbedOptions,
  type EmbeddingEmbedResult,
  type EmbeddingProvider,
  type EmbeddingVectorSpace,
  type ProcessingContext,
  type ProviderContext,
  type ProviderHealthCheckResult,
} from '@knowledge-graph/contracts';

import { KgeHttpClient } from './kge-http-client.js';
import { throwIfKgeAborted } from './kge-http-errors.js';
import type { KgeTransportOptions } from './kge-transport-options.js';

export interface SentenceTransformerEmbeddingProviderOptions extends KgeTransportOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly defaultModel?: string | undefined;
  readonly embeddingVectorSpace: EmbeddingVectorSpace;
  readonly maxBatchSize?: number | undefined;
  readonly skipInitialize?: boolean | undefined;
}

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

export function createSentenceTransformerEmbeddingProvider(
  options: SentenceTransformerEmbeddingProviderOptions,
): EmbeddingProvider {
  const providerName = options.name ?? 'sentence-transformers';
  const providerVersion = options.version ?? '0.0.0';
  const space = options.embeddingVectorSpace;
  const client = new KgeHttpClient({
    ...options,
    providerKind: 'embedding',
    providerName,
  });

  const provider: EmbeddingProvider = {
    name: providerName,
    version: providerVersion,
    kind: 'embedding',
    execution: 'remote',
    capabilities: ['batch'],
    embeddingVectorSpace: space,
    defaultModel: options.defaultModel ?? space.model,
    ...(options.maxBatchSize !== undefined
      ? { maxBatchSize: options.maxBatchSize }
      : {}),

    async initialize(context: ProviderContext): Promise<void> {
      context.logger.debug(
        'sentence-transformer embedding provider initialize',
      );
      if (options.skipInitialize === true) {
        return;
      }
      const signal = new AbortController().signal;
      const descriptor = await client.loadDescriptor(signal);
      const remote = descriptor.embedding;
      if (remote === undefined) {
        throw new KnowledgeGraphConfigurationError(
          'Remote service does not advertise embedding capabilities in its descriptor.',
        );
      }
      if (
        remote.dimensions !== space.dimensions ||
        remote.model !== space.model
      ) {
        throw new KnowledgeGraphConfigurationError(
          'Remote embedding model or dimensions do not match provider configuration.',
          {
            context: {
              configuredModel: space.model,
              configuredDimensions: space.dimensions,
              remoteModel: remote.model,
              remoteDimensions: remote.dimensions,
            },
          },
        );
      }
    },

    async healthCheck(
      context: ProviderContext,
    ): Promise<ProviderHealthCheckResult> {
      context.logger.debug(
        'sentence-transformer embedding provider health check',
      );
      try {
        const signal = new AbortController().signal;
        await client.loadDescriptor(signal);
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        };
      }
    },

    async embed(
      input: EmbeddingEmbedInput,
      ctx: ProcessingContext,
      embedOptions?: EmbeddingEmbedOptions | undefined,
    ): Promise<EmbeddingEmbedResult> {
      if (embedOptions?.signal?.aborted === true) {
        throwIfKgeAborted(embedOptions.signal, 'Embedding request aborted.');
      }
      throwIfKgeAborted(ctx.signal, 'Embedding request aborted before send.');
      const model = input.model ?? options.defaultModel ?? space.model;
      const { maxBatchSize } = resolveEmbeddingProviderLimits(
        options,
        input.items.length || 1,
      );
      const batches = chunkArray(input.items, maxBatchSize);
      const vectors: (readonly number[])[] = [];
      let responseModel = model;

      for (const batch of batches) {
        const wire = await client.embed(
          {
            model,
            items: batch.map((item) => ({
              text: item.text,
              kind: item.kind,
            })),
          },
          ctx.signal,
          space.dimensions,
        );
        responseModel = wire.model;
        if (wire.vectors.length !== batch.length) {
          throw new KnowledgeGraphConfigurationError(
            'Embedding response row count mismatch.',
            {
              context: {
                expected: batch.length,
                received: wire.vectors.length,
              },
            },
          );
        }
        for (const vector of wire.vectors) {
          vectors.push(vector);
        }
      }

      return { model: responseModel, vectors };
    },
  };

  return provider;
}
