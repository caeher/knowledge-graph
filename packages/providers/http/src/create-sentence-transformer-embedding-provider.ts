import {
  KnowledgeGraphConfigurationError,
  resolveEmbeddingProviderLimits,
  withEmbedSignal,
  type EmbeddingEmbedInput,
  type EmbeddingEmbedOptions,
  type EmbeddingEmbedResult,
  type EmbeddingProvider,
  type EmbeddingVectorSpace,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import { KgeHttpClient } from './kge-http-client.js';
import { throwIfKgeAborted } from './kge-http-errors.js';
import type { KgeTransportOptions } from './kge-transport-options.js';
import type { KgeEmbeddingCapabilities } from './protocol/types.js';

export interface SentenceTransformerEmbeddingProviderOptions extends KgeTransportOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly defaultModel?: string | undefined;
  readonly embeddingVectorSpace: EmbeddingVectorSpace;
  readonly maxBatchSize?: number | undefined;
  /** Pospone la negociación con el servicio a la primera llamada. */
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

  /** Comprueba que el servicio produce vectores del espacio configurado. */
  async function requireCompatibleSpace(
    signal: AbortSignal,
  ): Promise<KgeEmbeddingCapabilities> {
    const { embedding: remote } = await client.requireOperation(
      'embeddings.embed',
      signal,
    );
    if (remote === undefined) {
      throw new KnowledgeGraphConfigurationError(
        'Remote service does not advertise embedding capabilities in its descriptor.',
      );
    }
    const isNormalized = space.normalization !== 'none';
    if (
      remote.dimensions !== space.dimensions ||
      remote.model !== space.model ||
      (remote.normalization === 'l2') !== isNormalized
    ) {
      throw new KnowledgeGraphConfigurationError(
        'Remote embedding model, dimensions or normalization do not match provider configuration.',
        {
          context: {
            configuredModel: space.model,
            configuredDimensions: space.dimensions,
            configuredNormalization: space.normalization,
            remoteModel: remote.model,
            remoteDimensions: remote.dimensions,
            remoteNormalization: remote.normalization,
          },
        },
      );
    }
    return remote;
  }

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

    async initialize(): Promise<void> {
      if (options.skipInitialize !== true) {
        await requireCompatibleSpace(new AbortController().signal);
      }
    },

    healthCheck: () => client.checkHealth('embeddings.embed'),

    async embed(
      input: EmbeddingEmbedInput,
      ctx: ProcessingContext,
      embedOptions?: EmbeddingEmbedOptions | undefined,
    ): Promise<EmbeddingEmbedResult> {
      const { signal } = withEmbedSignal(ctx, embedOptions);
      throwIfKgeAborted(signal, 'Embedding request aborted before send.');
      const model = input.model ?? options.defaultModel ?? space.model;
      const remote = await requireCompatibleSpace(signal);
      const batchSize = Math.min(
        resolveEmbeddingProviderLimits(options, input.items.length || 1)
          .maxBatchSize,
        remote.maxBatchSize ?? Infinity,
      );
      const vectors: (readonly number[])[] = [];
      let responseModel = model;

      for (const batch of chunkArray(input.items, batchSize)) {
        const wire = await client.embed(
          {
            model,
            items: batch.map(({ text, kind }) => ({ text, kind })),
          },
          signal,
          space.dimensions,
        );
        responseModel = wire.model;
        vectors.push(...wire.vectors);
      }

      return { model: responseModel, vectors };
    },
  };

  return provider;
}
