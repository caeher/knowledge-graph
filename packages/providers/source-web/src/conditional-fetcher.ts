import {
  safeFetch,
  type SafeFetchOptions,
  type SafeFetchRequest,
  type SafeFetchResult,
} from './safe-fetch.js';

/**
 * Repite las lecturas con `If-None-Match` / `If-Modified-Since` y, ante un 304,
 * devuelve la respuesta anterior. Los validadores solo se envían junto a una copia
 * guardada, así que un 304 siempre se puede resolver.
 */
export class ConditionalFetcher {
  readonly #responses = new Map<string, SafeFetchResult>();

  constructor(private readonly options: Omit<SafeFetchOptions, 'signal'>) {}

  async fetch(
    request: Omit<SafeFetchRequest, 'ifNoneMatch' | 'ifModifiedSince'>,
    signal: AbortSignal,
  ): Promise<SafeFetchResult> {
    const { fetch, allowPrivateAddresses, maxBodyBytes } = this.options;
    const fetchOptions = { fetch, allowPrivateAddresses, maxBodyBytes, signal };
    if ((request.method ?? 'GET').toUpperCase() !== 'GET') {
      return safeFetch(request, fetchOptions);
    }
    const previous = this.#responses.get(request.url);
    const response = await safeFetch(
      {
        ...request,
        ifNoneMatch: previous?.etag,
        ifModifiedSince: previous?.lastModified,
      },
      fetchOptions,
    );
    if (response.status === 304 && previous !== undefined) {
      return previous;
    }
    if (
      response.status === 200 &&
      (response.etag !== undefined || response.lastModified !== undefined)
    ) {
      this.#responses.set(request.url, response);
    } else {
      this.#responses.delete(request.url);
    }
    return response;
  }
}
