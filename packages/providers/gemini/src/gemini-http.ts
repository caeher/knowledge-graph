import { KnowledgeGraphCancelledError } from '@caeher/knowledge-graph-contracts';

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export function resolveFetch(fetch?: FetchLike | undefined): FetchLike {
  if (fetch === undefined && typeof globalThis.fetch !== 'function') {
    throw new Error(
      'fetch is not available; inject a FetchLike implementation.',
    );
  }
  const implementation = fetch ?? globalThis.fetch.bind(globalThis);
  return async (input, init) => {
    try {
      return await implementation(input, init);
    } catch (cause) {
      const signal =
        init?.signal ?? (input instanceof Request ? input.signal : undefined);
      if (signal?.aborted) {
        throw new KnowledgeGraphCancelledError('HTTP request aborted.', {
          cause,
        });
      }
      throw cause;
    }
  };
}

export function joinBaseUrl(baseUrl: string, path: string): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const normalizedPath = path.startsWith('/') ? path.slice(1) : path;
  return new URL(normalizedPath, normalizedBase).toString();
}

export function buildModelActionUrl(
  baseUrl: string,
  model: string,
  action: 'generateContent' | 'streamGenerateContent',
  stream: boolean,
): string {
  const encodedModel = encodeURIComponent(model);
  const suffix = stream ? `${action}?alt=sse` : action;
  return joinBaseUrl(baseUrl, `v1beta/models/${encodedModel}:${suffix}`);
}
