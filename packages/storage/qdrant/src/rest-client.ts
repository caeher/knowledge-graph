import {
  createRateLimitProviderError,
  KnowledgeGraphCancelledError,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
  KnowledgeGraphProviderError,
  KnowledgeGraphTimeoutError,
  readRetryAfterMs,
  type SecretRef,
} from '@caeher/knowledge-graph-contracts';

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface RestClientOptions {
  readonly service: string;
  readonly url: string;
  readonly apiKey?: SecretRef | undefined;
  /** Cabeceras de autenticación a partir de la clave. */
  readonly authHeaders: (apiKey: string) => Record<string, string>;
  readonly headers?: Readonly<Record<string, string>> | undefined;
  readonly fetch?: FetchLike | undefined;
}

export interface RestRequest {
  readonly method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  readonly path: string;
  readonly body?: unknown;
  readonly signal?: AbortSignal | undefined;
}

export type RestClient = <T>(request: RestRequest) => Promise<T>;

/** Cliente JSON mínimo que nunca expone las credenciales en sus errores. */
export function createRestClient(options: RestClientOptions): RestClient {
  const { service } = options;
  const base = options.url.replace(/\/+$/, '');
  const send: FetchLike =
    options.fetch ?? ((url, init) => globalThis.fetch(url, init));

  return async <T>(request: RestRequest): Promise<T> => {
    const apiKey = await options.apiKey?.resolve();
    const secrets = [apiKey, ...Object.values(options.headers ?? {})].filter(
      (value): value is string => value !== undefined && value.length > 0,
    );
    const redact = (text: string): string =>
      secrets.reduce(
        (result, secret) => result.replaceAll(secret, '[redacted]'),
        text,
      );

    let response: Response;
    let text: string;
    try {
      response = await send(`${base}${request.path}`, {
        method: request.method,
        headers: {
          'content-type': 'application/json',
          ...options.headers,
          ...(apiKey === undefined ? {} : options.authHeaders(apiKey)),
        },
        ...(request.body === undefined
          ? {}
          : { body: JSON.stringify(request.body) }),
        ...(request.signal === undefined ? {} : { signal: request.signal }),
      });
      text = await response.text();
    } catch (error) {
      if (request.signal?.aborted === true) {
        throw new KnowledgeGraphCancelledError(
          `${service} request was cancelled.`,
          { cause: request.signal.reason },
        );
      }
      // La causa original puede citar una cabecera no válida.
      const detail = error instanceof Error ? error : new Error(String(error));
      const reason =
        detail.cause instanceof Error
          ? detail.cause.message || detail.message
          : detail.message;
      throw new KnowledgeGraphProviderError(
        `Could not connect to ${service}: ${redact(reason)}`,
        { retryable: true },
      );
    }

    if (response.ok) {
      return (text.length === 0 ? undefined : JSON.parse(text)) as T;
    }

    const body = redact(text).slice(0, 2_000);
    const context = { httpStatus: response.status, body };
    switch (response.status) {
      case 401:
      case 403:
        throw new KnowledgeGraphConfigurationError(
          `${service} rejected the credentials.`,
          { context: { ...context, secretId: options.apiKey?.id } },
        );
      case 404:
        throw new KnowledgeGraphNotFoundError(
          `${service} resource was not found.`,
          { context },
        );
      case 408:
        throw new KnowledgeGraphTimeoutError(`${service} request timed out.`, {
          context,
        });
      case 429:
        throw createRateLimitProviderError(
          `${service} rate limit exceeded.`,
          readRetryAfterMs({
            retryAfterHeader: response.headers.get('retry-after'),
          }) ?? 1_000,
          { context },
        );
      default:
        throw new KnowledgeGraphProviderError(
          `${service} request failed with status ${String(response.status)}: ${body}`,
          { context, retryable: response.status >= 500 },
        );
    }
  };
}
