import { KnowledgeGraphValidationError } from '@knowledge-graph/contracts';

import {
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
  readonly body?: string | undefined;
  readonly ifNoneMatch?: string | undefined;
  readonly ifModifiedSince?: string | undefined;
}

export interface SafeFetchResult {
  readonly url: string;
  readonly status: number;
  readonly headers: Headers;
  readonly body: string;
  readonly etag?: string | undefined;
  readonly lastModified?: string | undefined;
}

const MAX_REDIRECTS = 8;

export interface SafeFetchOptions extends SsrfGuardOptions {
  readonly fetch?: FetchLike | undefined;
  readonly signal?: AbortSignal | undefined;
}

function mergeHeaders(
  base: Readonly<Record<string, string>> | undefined,
  conditional: SafeFetchRequest,
): Headers {
  const headers = new Headers();
  if (base !== undefined) {
    for (const [key, value] of Object.entries(base)) {
      headers.set(key, value);
    }
  }
  if (conditional.ifNoneMatch !== undefined) {
    headers.set('If-None-Match', conditional.ifNoneMatch);
  }
  if (conditional.ifModifiedSince !== undefined) {
    headers.set('If-Modified-Since', conditional.ifModifiedSince);
  }
  return headers;
}

export async function safeFetch(
  request: SafeFetchRequest,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResult> {
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  let currentUrl = assertUrlAllowedForFetch(request.url, options).toString();
  let redirectCount = 0;

  while (true) {
    const init: RequestInit = {
      method: request.method ?? 'GET',
      headers: mergeHeaders(request.headers, request),
      redirect: 'manual',
    };
    if (options.signal !== undefined) {
      init.signal = options.signal;
    }
    if (request.body !== undefined) {
      init.body = request.body;
    }
    const response = await fetchImpl(currentUrl, init);

    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.status !== 304
    ) {
      const location = response.headers.get('location');
      if (location === null || location === '') {
        throw new KnowledgeGraphValidationError([
          { path: 'url', reason: 'Redirect response without Location header.' },
        ]);
      }
      redirectCount += 1;
      if (redirectCount > MAX_REDIRECTS) {
        throw new KnowledgeGraphValidationError([
          { path: 'url', reason: 'Too many redirects.' },
        ]);
      }
      currentUrl = assertUrlAllowedForFetch(
        new URL(location, currentUrl).toString(),
        options,
      ).toString();
      continue;
    }

    const body =
      response.status === 304 ? '' : await response.text().catch(() => '');
    const etag = response.headers.get('etag') ?? undefined;
    const lastModified = response.headers.get('last-modified') ?? undefined;

    return {
      url: currentUrl,
      status: response.status,
      headers: response.headers,
      body,
      ...(etag !== undefined ? { etag } : {}),
      ...(lastModified !== undefined ? { lastModified } : {}),
    };
  }
}
