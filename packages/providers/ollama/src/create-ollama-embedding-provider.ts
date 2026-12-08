import {
  KnowledgeGraphConfigurationError,
  KnowledgeGraphProviderError,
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
import {
  mapOllamaEmbeddingHttpError,
  throwIfEmbeddingAborted,
  throwIfEmbeddingModelMissing,
} from './ollama-embedding-errors.js';
import type {
  OllamaEmbedRequest,
  OllamaEmbedResponse,
  OllamaEmbeddingOptions,
} from './ollama-embedding-types.js';
import { joinBaseUrl, resolveFetch } from './ollama-http.js';
import { listOllamaModelNames } from './ollama-models.js';

const DEFAULT_BASE_URL = 'http://127.0.0.1:11434';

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

function resolveModelId(
  input: EmbeddingEmbedInput,
  defaultModel: string | undefined,
  spaceModel: string,
): string {
  const model = input.model ?? defaultModel ?? spaceModel;
  if (model.trim().length === 0) {
    throw new KnowledgeGraphConfigurationError(
      'Embedding model id is required (input.model or defaultModel).',
    );
  }
  return model;
}

export function createOllamaEmbeddingProvider(
  options: OllamaEmbeddingOptions,
): EmbeddingProvider {
  const providerName = options.name ?? 'ollama';
  const providerVersion = options.version ?? '0.0.0';
  const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
  const fetchImpl = resolveFetch(options.fetch);
  const verifyModelAvailability = options.verifyModelAvailability ?? true;
  const space = options.embeddingVectorSpace;

  async function ensureModelAvailable(
    model: string,
    ctx: ProcessingContext,
  ): Promise<void> {
    if (!verifyModelAvailability) {
      return;
    }
    const available = await listOllamaModelNames(
      fetchImpl,
      baseUrl,
      providerName,
      ctx,
    );
    throwIfEmbeddingModelMissing(providerName, model, available);
  }

  async function postEmbed(
    body: OllamaEmbedRequest,
    ctx: ProcessingContext,
  ): Promise<OllamaEmbedResponse> {
    throwIfEmbeddingAborted(ctx.signal);
    await ensureModelAvailable(body.model, ctx);
    const url = joinBaseUrl(baseUrl, 'api/embed');
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Por defecto Ollama recorta en silencio lo que no cabe en el contexto.
      body: JSON.stringify({
        ...body,
        truncate: options.lengthPolicy === 'truncate',
      }),
      signal: ctx.signal,
    });
    if (!response.ok) {
      const errorBody = await response.text();
      mapOllamaEmbeddingHttpError(providerName, response.status, errorBody);
    }
    return (await response.json()) as OllamaEmbedResponse;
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
    execution: 'remote',
    capabilities: ['batch'],
    embeddingVectorSpace: space,
    defaultModel: options.defaultModel ?? space.model,
    ...(options.maxBatchSize !== undefined
      ? { maxBatchSize: options.maxBatchSize }
      : {}),

    async healthCheck(
      context: ProviderContext,
    ): Promise<ProviderHealthCheckResult> {
      const ctx: ProcessingContext = {
        signal: new AbortController().signal,
        workspace: { root: 'ollama-embedding-health' },
        executionId: 'health-check',
        logger: context.logger,
      };
      try {
        await listOllamaModelNames(fetchImpl, baseUrl, providerName, ctx);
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
      const callContext = withEmbedSignal(ctx, embedOptions);
      throwIfEmbeddingAborted(callContext.signal);
      const model = resolveModelId(input, options.defaultModel, space.model);
      const prepared = input.items.map((item) =>
        prepareEmbeddingText(item.text, item.kind, options),
      );
      const { maxBatchSize } = resolveEmbeddingProviderLimits(
        options,
        prepared.length || 1,
      );
      const batches = chunkArray(prepared, maxBatchSize);
      const vectors: (readonly number[])[] = [];
      let responseModel = model;

      for (const batch of batches) {
        const payload = await postEmbed({ model, input: batch }, callContext);
        responseModel = payload.model ?? responseModel;
        const batchVectors = payload.embeddings ?? [];
        if (batchVectors.length !== batch.length) {
          throw new KnowledgeGraphProviderError(
            'Ollama embeddings response row count mismatch.',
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
      return { model: responseModel, vectors };
    },
  };

  return provider;
}
