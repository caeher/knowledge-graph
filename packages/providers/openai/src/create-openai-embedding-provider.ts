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
  mapOpenAiEmbeddingHttpError,
  throwIfEmbeddingAborted,
} from './openai-embedding-errors.js';
import type {
  OpenAiCompatibleEmbeddingOptions,
  OpenAiEmbeddingsRequest,
  OpenAiEmbeddingsResponse,
} from './openai-embedding-types.js';
import { joinBaseUrl, resolveFetch } from './openai-http.js';

/** Máximo de textos que admite la API en una petición. */
const MAX_API_BATCH_SIZE = 2048;
const DEFAULT_BASE_URL = 'https://api.openai.com/v1';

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

export function createOpenAiCompatibleEmbeddingProvider(
  options: OpenAiCompatibleEmbeddingOptions,
): EmbeddingProvider {
  const providerName = options.name ?? 'openai';
  const providerVersion = options.version ?? '0.0.0';
  const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
  const fetchImpl = resolveFetch(options.fetch);
  const space = options.embeddingVectorSpace;
  const requestDimensions = options.requestDimensions ?? space.dimensions;

  if (
    !Number.isInteger(requestDimensions) ||
    requestDimensions <= 0 ||
    requestDimensions !== space.dimensions
  ) {
    throw new KnowledgeGraphConfigurationError(
      'requestDimensions must match embeddingVectorSpace.dimensions.',
      {
        context: {
          requestDimensions,
          spaceDimensions: space.dimensions,
        },
      },
    );
  }

  async function resolveApiKey(): Promise<string> {
    const value = await options.apiKey.resolve();
    if (value.trim().length === 0) {
      throw new KnowledgeGraphConfigurationError(
        'OpenAI-compatible API key is empty after resolution.',
        {
          context: {
            provider: 'embedding',
            name: providerName,
            secretId: options.apiKey.id,
          },
        },
      );
    }
    return value;
  }

  async function postEmbeddings(
    body: OpenAiEmbeddingsRequest,
    ctx: ProcessingContext,
  ): Promise<OpenAiEmbeddingsResponse> {
    throwIfEmbeddingAborted(ctx.signal);
    const apiKey = await resolveApiKey();
    const headers = new Headers({
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    });
    if (options.organization !== undefined) {
      headers.set('OpenAI-Organization', options.organization);
    }
    if (options.project !== undefined) {
      headers.set('OpenAI-Project', options.project);
    }
    const url = joinBaseUrl(baseUrl, 'embeddings');
    const response = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...body,
        // Los modelos de dimensión fija rechazan este parámetro.
        ...(options.requestDimensions !== undefined ||
        body.model.startsWith('text-embedding-3')
          ? { dimensions: requestDimensions }
          : {}),
        encoding_format: 'float',
      }),
      signal: ctx.signal,
    });
    if (!response.ok) {
      const errorBody = await response.text();
      mapOpenAiEmbeddingHttpError(
        providerName,
        response.status,
        errorBody,
        response.headers,
      );
    }
    return (await response.json()) as OpenAiEmbeddingsResponse;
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
      _context: ProviderContext,
    ): Promise<ProviderHealthCheckResult> {
      void _context;
      try {
        const apiKey = await resolveApiKey();
        if (apiKey.length === 0) {
          return { ok: false, message: 'API key resolves empty.' };
        }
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
        MAX_API_BATCH_SIZE,
      );
      const batches = chunkArray(prepared, maxBatchSize);
      const vectors: (readonly number[])[] = [];
      let responseModel = model;

      for (const batch of batches) {
        const payload = await postEmbeddings(
          { model, input: batch },
          callContext,
        ).catch((error: unknown) => {
          throwIfEmbeddingAborted(callContext.signal);
          throw error;
        });
        responseModel = payload.model ?? responseModel;
        const rows = [...(payload.data ?? [])].sort(
          (left, right) => (left.index ?? 0) - (right.index ?? 0),
        );
        if (rows.length !== batch.length) {
          throw new KnowledgeGraphProviderError(
            'OpenAI-compatible embeddings response row count mismatch.',
            {
              context: {
                expected: batch.length,
                received: rows.length,
              },
            },
          );
        }
        for (const row of rows) {
          vectors.push(row.embedding ?? []);
        }
      }

      assertVectorDimensions(vectors);
      return { model: responseModel, vectors };
    },
  };

  return provider;
}
