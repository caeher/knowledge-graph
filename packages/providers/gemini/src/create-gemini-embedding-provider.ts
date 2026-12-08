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
  type EmbeddingTextKind,
  type ProcessingContext,
  type ProviderContext,
  type ProviderHealthCheckResult,
} from '@caeher/knowledge-graph-contracts';

import { prepareEmbeddingText } from './embedding-text.js';
import {
  mapGeminiEmbeddingHttpError,
  throwIfEmbeddingAborted,
} from './gemini-embedding-errors.js';
import type {
  GeminiBatchEmbedRequest,
  GeminiBatchEmbedResponse,
  GeminiEmbeddingOptions,
  GeminiEmbeddingTaskType,
} from './gemini-embedding-types.js';
import { joinBaseUrl, resolveFetch } from './gemini-http.js';

/** Máximo de textos que admite la API en una petición. */
const MAX_API_BATCH_SIZE = 100;
const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com';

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

function normalizeL2(vector: readonly number[]): readonly number[] {
  const norm = Math.hypot(...vector);
  return norm === 0 ? vector : vector.map((value) => value / norm);
}

function resolveTaskType(
  kind: EmbeddingTextKind,
  options: GeminiEmbeddingOptions,
): GeminiEmbeddingTaskType {
  if (kind === 'query') {
    return options.queryTaskType ?? 'RETRIEVAL_QUERY';
  }
  return options.documentTaskType ?? 'RETRIEVAL_DOCUMENT';
}

function buildBatchEmbedUrl(baseUrl: string, model: string): string {
  const encodedModel = encodeURIComponent(model);
  return joinBaseUrl(
    baseUrl,
    `v1beta/models/${encodedModel}:batchEmbedContents`,
  );
}

export function createGeminiEmbeddingProvider(
  options: GeminiEmbeddingOptions,
): EmbeddingProvider {
  const providerName = options.name ?? 'gemini';
  const providerVersion = options.version ?? '0.0.0';
  const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
  const fetchImpl = resolveFetch(options.fetch);
  const space = options.embeddingVectorSpace;
  const outputDimensionality = options.outputDimensionality ?? space.dimensions;

  if (
    !Number.isInteger(outputDimensionality) ||
    outputDimensionality <= 0 ||
    outputDimensionality !== space.dimensions
  ) {
    throw new KnowledgeGraphConfigurationError(
      'outputDimensionality must match embeddingVectorSpace.dimensions.',
      {
        context: {
          outputDimensionality,
          spaceDimensions: space.dimensions,
        },
      },
    );
  }

  async function resolveApiKey(): Promise<string> {
    const value = await options.apiKey.resolve();
    if (value.trim().length === 0) {
      throw new KnowledgeGraphConfigurationError(
        'Gemini API key is empty after resolution.',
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

  async function postBatchEmbed(
    model: string,
    body: GeminiBatchEmbedRequest,
    ctx: ProcessingContext,
  ): Promise<GeminiBatchEmbedResponse> {
    throwIfEmbeddingAborted(ctx.signal);
    const apiKey = await resolveApiKey();
    const url = buildBatchEmbedUrl(baseUrl, model);
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: ctx.signal,
    });
    if (!response.ok) {
      const errorBody = await response.text();
      mapGeminiEmbeddingHttpError(
        providerName,
        response.status,
        errorBody,
        response.headers,
      );
    }
    return (await response.json()) as GeminiBatchEmbedResponse;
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
      const preparedItems = input.items.map((item) => ({
        text: prepareEmbeddingText(item.text, item.kind, options),
        kind: item.kind,
      }));
      const { maxBatchSize } = resolveEmbeddingProviderLimits(
        options,
        MAX_API_BATCH_SIZE,
      );
      const batches = chunkArray(preparedItems, maxBatchSize);
      const vectors: (readonly number[])[] = [];

      for (const batch of batches) {
        const requestBody: GeminiBatchEmbedRequest = {
          requests: batch.map((item) => ({
            model: `models/${model}`,
            content: { parts: [{ text: item.text }] },
            taskType: resolveTaskType(item.kind, options),
            outputDimensionality,
          })),
        };
        const payload = await postBatchEmbed(model, requestBody, callContext);
        const rows = payload.embeddings ?? [];
        if (rows.length !== batch.length) {
          throw new KnowledgeGraphProviderError(
            'Gemini embeddings response row count mismatch.',
            {
              context: {
                expected: batch.length,
                received: rows.length,
              },
            },
          );
        }
        for (const row of rows) {
          const values = row.values ?? [];
          // Gemini solo normaliza los vectores de dimensión completa.
          vectors.push(
            space.normalization !== 'none' ? normalizeL2(values) : values,
          );
        }
      }

      assertVectorDimensions(vectors);
      return { model, vectors };
    },
  };

  return provider;
}
