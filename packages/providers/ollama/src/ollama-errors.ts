import {
  createRateLimitProviderError,
  KnowledgeGraphCancelledError,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
  KnowledgeGraphProviderError,
  KnowledgeGraphTimeoutError,
} from '@caeher/knowledge-graph-contracts';

function providerNameContext(providerName: string): Record<string, unknown> {
  return { provider: 'llm', name: providerName };
}

export function mapOllamaHttpError(
  providerName: string,
  status: number,
  bodyText: string,
  cause?: unknown,
): never {
  const context = {
    ...providerNameContext(providerName),
    httpStatus: status,
    body: bodyText.slice(0, 2_000),
  };

  switch (status) {
    case 404:
      throw new KnowledgeGraphNotFoundError('Ollama resource was not found.', {
        cause,
        context,
      });
    case 408:
      throw new KnowledgeGraphTimeoutError('Ollama request timed out.', {
        cause,
        context,
      });
    case 429:
      throw createRateLimitProviderError('Ollama rate limit exceeded.', 1_000, {
        cause,
        context,
      });
    default:
      break;
  }

  if (status >= 500) {
    throw new KnowledgeGraphProviderError('Ollama returned a server error.', {
      cause,
      context,
      retryable: true,
    });
  }

  if (status >= 400) {
    throw new KnowledgeGraphProviderError(
      `Ollama request failed with status ${String(status)}.`,
      { cause, context, retryable: false },
    );
  }

  throw new KnowledgeGraphProviderError('Ollama request failed.', {
    cause,
    context,
    retryable: false,
  });
}

export function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new KnowledgeGraphCancelledError('LLM request aborted before send.');
  }
}

export function throwIfModelMissing(
  providerName: string,
  model: string,
  available: readonly string[],
): void {
  if (available.length === 0) {
    throw new KnowledgeGraphConfigurationError(
      `Ollama returned no models; cannot use "${model}".`,
      { context: { provider: 'llm', name: providerName, model } },
    );
  }
  const ok = available.some(
    (name) => name === model || name.startsWith(`${model}:`),
  );
  if (!ok) {
    throw new KnowledgeGraphNotFoundError(
      `Ollama model "${model}" is not available locally.`,
      {
        context: {
          provider: 'llm',
          name: providerName,
          model,
          availableModels: available.slice(0, 32),
        },
      },
    );
  }
}
