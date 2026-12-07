import type { FetchLike } from '@knowledge-graph/provider-source-web';

export function resolveFetch(fetch?: FetchLike | undefined): FetchLike {
  if (fetch !== undefined) {
    return fetch;
  }
  if (typeof globalThis.fetch !== 'function') {
    throw new Error(
      'fetch is not available; inject a FetchLike implementation.',
    );
  }
  return globalThis.fetch.bind(globalThis);
}
