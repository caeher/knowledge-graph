import { KnowledgeGraphValidationError } from '@caeher/knowledge-graph-contracts';

import type { ConditionalFetcher } from './conditional-fetcher.js';
import {
  assertSuccessfulResponse,
  headersForOtherOrigin,
  parseJsonResponse,
  type SafeFetchResult,
} from './safe-fetch.js';
import type { HttpApiSourceOptions } from './web-source-types.js';

export interface HttpApiPage {
  readonly url: string;
  readonly page: number;
  readonly payload: unknown;
  readonly response: SafeFetchResult;
}

/** URL con `rel="next"` de una cabecera `Link` (RFC 8288). */
export function parseLinkHeaderNext(headers: Headers): string | undefined {
  const links = (headers.get('link') ?? '').matchAll(
    /<([^>]*)>((?:\s*;\s*[\w*-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"',;]+))*)/g,
  );
  for (const [, target, parameters] of links) {
    const rel = /;\s*rel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"',;]+))/i.exec(
      parameters!,
    );
    const relations = (rel?.[1] ?? rel?.[2] ?? rel?.[3] ?? '').toLowerCase();
    if (relations.split(/\s+/).includes('next')) {
      return target;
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

export async function fetchHttpApiPage(
  options: HttpApiSourceOptions,
  url: string,
  fetcher: ConditionalFetcher,
  signal: AbortSignal,
): Promise<{ readonly payload: unknown; readonly response: SafeFetchResult }> {
  const sameOrigin = new URL(url).origin === new URL(options.url).origin;
  const response = await fetcher.fetch(
    {
      url,
      method: options.method,
      // La URL siguiente la elige el servidor: no debe llevarse credenciales.
      headers: sameOrigin
        ? options.headers
        : headersForOtherOrigin(options.headers),
      body: options.body,
    },
    signal,
  );
  assertSuccessfulResponse(response, 'HTTP API page');
  return { payload: parseJsonResponse(response, 'HTTP API page'), response };
}

export async function* iterateHttpApiPages(
  options: HttpApiSourceOptions,
  fetcher: ConditionalFetcher,
  signal: AbortSignal,
): AsyncGenerator<HttpApiPage> {
  const { pagination } = options;
  const maxPages = pagination?.maxPages ?? 1;
  if (!Number.isSafeInteger(maxPages) || maxPages < 0) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'pagination.maxPages',
        reason: 'Expected a non-negative integer.',
      },
    ]);
  }
  const firstPage = pagination?.startPage ?? 1;
  const visited = new Set<string>();
  let url = options.url;

  for (let count = 0; count < maxPages; count += 1) {
    const page = firstPage + count;
    if (pagination?.type === 'query') {
      const pageUrl = new URL(options.url);
      pageUrl.searchParams.set(pagination.param ?? 'page', String(page));
      url = pageUrl.toString();
    }
    if (visited.has(url)) {
      return;
    }
    visited.add(url);

    const { payload, response } = await fetchHttpApiPage(
      options,
      url,
      fetcher,
      signal,
    );
    yield { url, page, payload, response };

    if (pagination === undefined) {
      return;
    }
    if (pagination.type === 'query') {
      continue;
    }
    const next =
      pagination.type === 'link-header'
        ? parseLinkHeaderNext(response.headers)
        : readJsonPointer(payload, pagination.nextUrlField ?? '/next');
    if (typeof next !== 'string' || next === '' || !URL.canParse(next, url)) {
      return;
    }
    url = new URL(next, url).toString();
  }
}
