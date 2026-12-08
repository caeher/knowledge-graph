import {
  createRateLimitProviderError,
  KnowledgeGraphCancelledError,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
  KnowledgeGraphProviderError,
  KnowledgeGraphTimeoutError,
} from '@caeher/knowledge-graph-contracts';

function readRetryAfterMs(headers: Headers): number | undefined {
  const header = headers.get('retry-after');
  if (header === null) {
    return undefined;
  }
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.ceil(seconds * 1_000);
  }
  const dateMs = Date.parse(header);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - Date.now();
    return delta > 0 ? delta : undefined;
  }
  return undefined;
}

function providerNameContext(providerName: string): Record<string, unknown> {
  return { provider: 'embedding', name: providerName };
}

export function mapOpenAiEmbeddingHttpError(
  providerName: string,
  status: number,
  bodyText: string,
  headers: Headers,
  cause?: unknown,
): never {
  const context = {
    ...providerNameContext(providerName),
    httpStatus: status,
    body: bodyText.slice(0, 2_000),
  };

  switch (status) {
    case 401:
    case 403:
      throw new KnowledgeGraphConfigurationError(
        'OpenAI-compatible embeddings API rejected the API key.',
        { cause, context },
      );
    case 404:
      throw new KnowledgeGraphNotFoundError(
        'OpenAI-compatible embeddings API resource was not found.',
        { cause, context },
      );
    case 408:
      throw new KnowledgeGraphTimeoutError(
        'OpenAI-compatible embeddings API request timed out.',
        { cause, context },
      );
    case 429: {
      const retryAfterMs = readRetryAfterMs(headers) ?? 1_000;
      throw createRateLimitProviderError(
        'OpenAI-compatible embeddings API rate limit exceeded.',
        retryAfterMs,
        { cause, context },
      );
    }
    default:
      break;
  }

  if (status >= 500) {
    throw new KnowledgeGraphProviderError(
      'OpenAI-compatible embeddings API returned a server error.',
      { cause, context, retryable: true },
    );
  }

  throw new KnowledgeGraphProviderError(
    `OpenAI-compatible embeddings API request failed with status ${String(status)}.`,
    { cause, context, retryable: false },
  );
}

export function throwIfEmbeddingAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new KnowledgeGraphCancelledError(
      'Embedding request aborted before send.',
    );
  }
}
