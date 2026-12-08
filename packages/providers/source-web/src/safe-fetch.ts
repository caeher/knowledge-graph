import {
  assertNotCancelled,
  createRateLimitProviderError,
  decodeDocumentBytes,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
  KnowledgeGraphProviderError,
  KnowledgeGraphValidationError,
  readRetryAfterMs,
} from '@caeher/knowledge-graph-contracts';

import {
  assertHostResolvesPublicly,
  assertUrlAllowedForFetch,
  type SsrfGuardOptions,
} from './ssrf-guard.js';

export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface SafeFetchRequest {
  readonly url: string;
  readonly method?: string | undefined;
  readonly headers?: Readonly<Record<string, string>> | undefined;
  readonly body?: string | Uint8Array<ArrayBuffer> | undefined;
  readonly ifNoneMatch?: string | undefined;
  readonly ifModifiedSince?: string | undefined;
}

export interface SafeFetchResult {
  /** URL final, tras las redirecciones. */
  readonly url: string;
  readonly status: number;
  readonly headers: Headers;
  /** Cuerpo decodificado; si `encoding` es `binary`, un carácter por byte. */
  readonly body: string;
  readonly bytes: Uint8Array;
  readonly encoding: string;
  /** Tipo de `content-type`, sin parámetros. */
  readonly mimeType?: string | undefined;
  readonly etag?: string | undefined;
  readonly lastModified?: string | undefined;
}

const MAX_REDIRECTS = 8;
const DEFAULT_MAX_BODY_BYTES = 64 * 1024 * 1024;

/** Cabeceras sin credenciales, las únicas que se envían a otro origen. */
const CROSS_ORIGIN_HEADERS = new Set([
  'accept',
  'accept-encoding',
  'accept-language',
  'content-encoding',
  'content-type',
  'user-agent',
]);

export interface SafeFetchOptions extends SsrfGuardOptions {
  readonly fetch?: FetchLike | undefined;
  readonly signal?: AbortSignal | undefined;
  /** Tamaño máximo de la respuesta ya descomprimida; por defecto 64 MiB. */
  readonly maxBodyBytes?: number | undefined;
}

/** Quita las cabeceras que podrían contener credenciales del origen inicial. */
export function headersForOtherOrigin(
  headers: Readonly<Record<string, string>> | undefined,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers ?? {}).filter(([name]) =>
      CROSS_ORIGIN_HEADERS.has(name.toLowerCase()),
    ),
  );
}

async function readBody(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array> {
  if (response.body === null) {
    return new Uint8Array();
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    length += value.byteLength;
    if (length > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new KnowledgeGraphValidationError([
        {
          path: 'response.body',
          reason: `Response exceeds ${String(maxBytes)} bytes.`,
        },
      ]);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** Los errores de red son reintentables; la cancelación, no. */
async function withNetworkErrors<T>(
  url: string,
  signal: AbortSignal | undefined,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (cause) {
    if (signal !== undefined) {
      assertNotCancelled({ signal });
    }
    if (cause instanceof KnowledgeGraphValidationError) {
      throw cause;
    }
    throw new KnowledgeGraphProviderError(
      `Request to ${describeUrl(url)} failed.`,
      { cause, retryable: true },
    );
  }
}

/** URL sin la consulta ni el usuario, que pueden contener secretos. */
export function describeUrl(url: string): string {
  const { origin, pathname } = new URL(url);
  return origin + pathname;
}

export async function safeFetch(
  request: SafeFetchRequest,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResult> {
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  let url = assertUrlAllowedForFetch(request.url, options);
  let method = request.method ?? 'GET';
  let body = request.body;
  let headers: Record<string, string> = { ...request.headers };
  if (request.ifNoneMatch !== undefined) {
    headers['If-None-Match'] = request.ifNoneMatch;
  }
  if (request.ifModifiedSince !== undefined) {
    headers['If-Modified-Since'] = request.ifModifiedSince;
  }

  for (let redirects = 0; ; redirects += 1) {
    if (options.signal !== undefined) {
      assertNotCancelled({ signal: options.signal });
    }
    if (options.fetch === undefined) {
      // Un `fetch` inyectado puede usar su propia resolución o un proxy.
      await assertHostResolvesPublicly(url, options);
    }
    const currentUrl = url.toString();
    const init: RequestInit = {
      method,
      headers,
      redirect: 'manual',
      ...(options.signal === undefined ? {} : { signal: options.signal }),
      ...(body === undefined ? {} : { body }),
    };
    const response = await withNetworkErrors(currentUrl, options.signal, () =>
      fetchImpl(currentUrl, init),
    );

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel().catch(() => undefined);
      const location = response.headers.get('location');
      if (location === null || !URL.canParse(location, currentUrl)) {
        throw new KnowledgeGraphValidationError([
          {
            path: 'url',
            reason: 'Redirect response without a valid Location header.',
          },
        ]);
      }
      if (redirects >= MAX_REDIRECTS) {
        throw new KnowledgeGraphValidationError([
          { path: 'url', reason: 'Too many redirects.' },
        ]);
      }
      const next = assertUrlAllowedForFetch(
        new URL(location, currentUrl).toString(),
        options,
      );
      if (next.origin !== url.origin) {
        headers = headersForOtherOrigin(headers);
      }
      if (
        response.status === 303 ||
        (response.status < 303 && method.toUpperCase() === 'POST')
      ) {
        method = 'GET';
        body = undefined;
      }
      url = next;
      continue;
    }

    const bytes = await withNetworkErrors(currentUrl, options.signal, () =>
      readBody(response, options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES),
    );
    const contentType = response.headers.get('content-type') ?? '';
    const mimeType =
      contentType.split(';', 1)[0]!.trim().toLowerCase() || undefined;
    const charset = /;\s*charset\s*=\s*"?([^\s;"]+)/i.exec(contentType)?.[1];
    const decoded = decodeDocumentBytes(bytes, { mimeType, charset });
    return {
      url: currentUrl,
      status: response.status,
      headers: response.headers,
      body: decoded.content,
      encoding: decoded.encoding,
      bytes,
      mimeType,
      etag: response.headers.get('etag') ?? undefined,
      lastModified: response.headers.get('last-modified') ?? undefined,
    };
  }
}

/** Traduce un estado de error a los errores de la librería, sin incluir secretos. */
export function assertSuccessfulResponse(
  response: SafeFetchResult,
  resource: string,
): void {
  const { status, headers } = response;
  if (status >= 200 && status < 300) {
    return;
  }
  const message = `${resource} request failed with status ${String(status)}.`;
  const context = { httpStatus: status, url: describeUrl(response.url) };
  const exhausted = headers.get('x-ratelimit-remaining') === '0';
  if (status === 429 || (status === 403 && exhausted)) {
    const reset = Number(headers.get('x-ratelimit-reset')) * 1_000;
    const retryAfterMs =
      readRetryAfterMs({ retryAfterHeader: headers.get('retry-after') }) ??
      (exhausted && reset > Date.now() ? reset - Date.now() : 1_000);
    throw createRateLimitProviderError(message, retryAfterMs, { context });
  }
  if (status === 401 || status === 403) {
    throw new KnowledgeGraphConfigurationError(message, { context });
  }
  if (status === 404 || status === 410) {
    throw new KnowledgeGraphNotFoundError(message, { context });
  }
  throw new KnowledgeGraphProviderError(message, {
    context,
    retryable: status >= 500 || status === 408,
  });
}

export function parseJsonResponse(
  response: SafeFetchResult,
  resource: string,
): unknown {
  try {
    return JSON.parse(response.body) as unknown;
  } catch (cause) {
    throw new KnowledgeGraphProviderError(
      `${resource} response is not valid JSON.`,
      { cause, context: { url: describeUrl(response.url) }, retryable: false },
    );
  }
}
