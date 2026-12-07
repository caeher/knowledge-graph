import type { HttpApiPagination } from './web-source-types.js';
import { safeFetch, type SafeFetchOptions } from './safe-fetch.js';

export interface PagedFetchResult {
  readonly url: string;
  readonly page: number;
  readonly status: number;
  readonly body: string;
  readonly etag?: string | undefined;
  readonly lastModified?: string | undefined;
  readonly headers: Headers;
}

function parseLinkHeaderNext(headers: Headers): string | undefined {
  const link = headers.get('link');
  if (link === null) {
    return undefined;
  }
  const parts = link.split(',');
  for (const part of parts) {
    const section = part.trim();
    if (!section.includes('rel="next"') && !section.includes("rel='next'")) {
      continue;
    }
    const match = /<([^>]+)>/.exec(section);
    if (match?.[1] !== undefined) {
      return match[1];
    }
  }
  return undefined;
}

function readJsonPointer(payload: unknown, pointer: string): unknown {
  if (!pointer.startsWith('/') || pointer === '/') {
    return payload;
  }
  const segments = pointer.split('/').slice(1);
  let current: unknown = payload;
  for (const segment of segments) {
    if (typeof current !== 'object' || current === null) {
      return undefined;
    }
    const key = segment.replace(/~1/g, '/').replace(/~0/g, '~');
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

export async function* iterateHttpApiPages(
  startUrl: string,
  pagination: HttpApiPagination | undefined,
  request: {
    readonly method?: string | undefined;
    readonly headers?: Readonly<Record<string, string>> | undefined;
    readonly body?: string | undefined;
  },
  fetchOptions: SafeFetchOptions,
): AsyncGenerator<PagedFetchResult> {
  let page =
    pagination?.startPage ??
    (pagination?.type === 'query' ? (pagination.startPage ?? 1) : 1);
  let url = startUrl;
  let pagesFetched = 0;
  const maxPages = pagination?.maxPages ?? 1;

  while (pagesFetched < maxPages) {
    let requestUrl = url;
    if (pagination?.type === 'query') {
      const param = pagination.param ?? 'page';
      const parsed = new URL(url);
      parsed.searchParams.set(param, String(page));
      requestUrl = parsed.toString();
    }

    const response = await safeFetch(
      {
        url: requestUrl,
        method: request.method,
        headers: request.headers,
        body: request.body,
      },
      fetchOptions,
    );

    yield {
      url: requestUrl,
      page,
      status: response.status,
      body: response.body,
      headers: response.headers,
      ...(response.etag !== undefined ? { etag: response.etag } : {}),
      ...(response.lastModified !== undefined
        ? { lastModified: response.lastModified }
        : {}),
    };

    pagesFetched += 1;
    if (pagesFetched >= maxPages) {
      break;
    }

    if (pagination === undefined) {
      break;
    }

    let nextUrl: string | undefined;
    switch (pagination.type) {
      case 'link-header':
        nextUrl = parseLinkHeaderNext(response.headers);
        break;
      case 'query':
        page += 1;
        continue;
      case 'json-pointer': {
        const field = pagination.nextUrlField ?? '/next';
        const json = JSON.parse(response.body) as unknown;
        const value = readJsonPointer(json, field);
        nextUrl = typeof value === 'string' ? value : undefined;
        break;
      }
      default: {
        const _exhaustive: never = pagination.type;
        return _exhaustive;
      }
    }

    if (nextUrl === undefined || nextUrl === '') {
      break;
    }
    url = new URL(nextUrl, requestUrl).toString();
    page += 1;
  }
}
