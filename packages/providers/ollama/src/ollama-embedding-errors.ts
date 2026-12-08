import {
  KnowledgeGraphCancelledError,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
  KnowledgeGraphProviderError,
} from '@caeher/knowledge-graph-contracts';

export function mapOllamaEmbeddingHttpError(
  providerName: string,
  status: number,
  bodyText: string,
  cause?: unknown,
): never {
  const context = {
    provider: 'embedding',
    name: providerName,
    httpStatus: status,
    body: bodyText.slice(0, 2_000),
  };

  switch (status) {
    case 404:
      throw new KnowledgeGraphNotFoundError(
        'Ollama embeddings resource was not found.',
        {
          cause,
          context,
        },
      );
    default:
      break;
  }

  if (status >= 500) {
    throw new KnowledgeGraphProviderError('Ollama embeddings server error.', {
      cause,
      context,
      retryable: true,
    });
  }

  if (status >= 400) {
    throw new KnowledgeGraphProviderError(
      `Ollama embeddings request failed with status ${String(status)}.`,
      { cause, context, retryable: false },
    );
  }

  throw new KnowledgeGraphProviderError('Ollama embeddings request failed.', {
    cause,
    context,
    retryable: false,
  });
}

export function throwIfEmbeddingAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new KnowledgeGraphCancelledError(
      'Embedding request aborted before send.',
    );
  }
}

export function throwIfEmbeddingModelMissing(
  providerName: string,
  model: string,
  available: readonly string[],
): void {
  if (available.length === 0) {
    throw new KnowledgeGraphConfigurationError(
      `Ollama returned no models; cannot use "${model}" for embeddings.`,
      { context: { provider: 'embedding', name: providerName, model } },
    );
  }
  const ok = available.some(
    (name) => name === model || name.startsWith(`${model}:`),
  );
  if (!ok) {
    throw new KnowledgeGraphNotFoundError(
      `Ollama model "${model}" is not available locally for embeddings.`,
      {
        context: {
          provider: 'embedding',
          name: providerName,
          model,
          availableModels: available.slice(0, 32),
        },
      },
    );
  }
}
