import { KnowledgeGraphConfigurationError } from '@knowledge-graph/contracts';
import {
  assertUrlAllowedForFetch,
  safeFetch,
  type FetchLike,
} from '@knowledge-graph/provider-source-web';

import { decodeResponseBody, maybeCompressRequestBody } from './compress.js';
import { mapKgeHttpError, throwIfKgeAborted } from './kge-http-errors.js';
import { joinBaseUrl } from './join-base-url.js';
import {
  KGE_DESCRIPTOR_PATH,
  KGE_EMBEDDING_EMBED_PATH,
  KGE_ENTITY_EXTRACT_PATH,
  KGE_KEYWORD_EXTRACT_PATH,
  KGE_PROTOCOL_VERSION,
} from './protocol/constants.js';
import { assertCompatibleProtocolVersion } from './protocol/semver.js';
import type {
  KgeDescriptor,
  KgeEmbeddingEmbedRequest,
  KgeEmbeddingEmbedResponse,
  KgeEntityExtractRequest,
  KgeEntityExtractResponse,
  KgeKeywordExtractRequest,
  KgeKeywordExtractResponse,
} from './protocol/types.js';
import {
  assertOperationSupported,
  parseKgeDescriptor,
} from './protocol/validate-descriptor.js';
import { parseKgeEmbeddingEmbedResponse } from './protocol/validate-embeddings.js';
import { parseKgeEntityExtractResponse } from './protocol/validate-entities.js';
import { parseKgeKeywordExtractResponse } from './protocol/validate-keywords.js';
import type { KgeTransportOptions } from './kge-transport-options.js';
import { resolveFetch } from './resolve-fetch.js';

export interface KgeHttpClientOptions extends KgeTransportOptions {
  readonly clientProtocolVersion?: string | undefined;
  readonly providerKind: string;
  readonly providerName: string;
}

export class KgeHttpClient {
  readonly #options: KgeHttpClientOptions;
  readonly #fetch: FetchLike;
  #descriptor: KgeDescriptor | undefined;

  constructor(options: KgeHttpClientOptions) {
    this.#options = options;
    this.#fetch = resolveFetch(options.fetch);
  }

  get descriptor(): KgeDescriptor | undefined {
    return this.#descriptor;
  }

  async loadDescriptor(signal: AbortSignal): Promise<KgeDescriptor> {
    throwIfKgeAborted(signal, 'Descriptor request aborted before send.');
    const url = joinBaseUrl(this.#options.baseUrl, KGE_DESCRIPTOR_PATH);
    const headers = await this.#buildHeaders(false);
    const result = await safeFetch(
      { url, method: 'GET', headers },
      {
        fetch: this.#fetch,
        signal,
        allowPrivateAddresses: this.#options.allowPrivateAddresses,
      },
    );
    if (result.status < 200 || result.status >= 300) {
      mapKgeHttpError(
        this.#options.providerKind,
        this.#options.providerName,
        result.status,
        result.body,
        result.headers,
      );
    }
    let payload: unknown;
    try {
      payload = JSON.parse(result.body) as unknown;
    } catch (cause) {
      mapKgeHttpError(
        this.#options.providerKind,
        this.#options.providerName,
        502,
        result.body,
        result.headers,
        cause,
      );
    }
    const descriptor = parseKgeDescriptor(payload);
    const clientVersion =
      this.#options.clientProtocolVersion ?? KGE_PROTOCOL_VERSION;
    assertCompatibleProtocolVersion(clientVersion, descriptor.protocolVersion);
    this.#descriptor = descriptor;
    return descriptor;
  }

  async postJson<T>(
    path: string,
    body: unknown,
    signal: AbortSignal,
    parse: (payload: unknown) => T,
  ): Promise<T> {
    throwIfKgeAborted(signal, 'HTTP request aborted before send.');
    const url = assertUrlAllowedForFetch(
      joinBaseUrl(this.#options.baseUrl, path),
      { allowPrivateAddresses: this.#options.allowPrivateAddresses },
    ).toString();
    const json = JSON.stringify(body);
    const compressed = maybeCompressRequestBody(
      json,
      this.#options.compressRequestBodies === true,
    );
    const headers = await this.#buildHeaders(
      this.#options.acceptCompressedResponses === true,
    );
    headers['Content-Type'] = 'application/json';
    if (compressed.encoding !== undefined) {
      headers['Content-Encoding'] = compressed.encoding;
    }

    const init: RequestInit = {
      method: 'POST',
      headers,
      signal,
      redirect: 'manual',
    };
    init.body =
      typeof compressed.body === 'string'
        ? compressed.body
        : Buffer.from(compressed.body);

    const response = await this.#fetch(url, init);
    const responseEncoding = response.headers.get('content-encoding');
    const buffer = await response.arrayBuffer();
    const bodyText = decodeResponseBody(buffer, responseEncoding);
    if (!response.ok) {
      mapKgeHttpError(
        this.#options.providerKind,
        this.#options.providerName,
        response.status,
        bodyText,
        response.headers,
      );
    }
    let payload: unknown;
    try {
      payload = JSON.parse(bodyText) as unknown;
    } catch (cause) {
      mapKgeHttpError(
        this.#options.providerKind,
        this.#options.providerName,
        502,
        bodyText,
        response.headers,
        cause,
      );
    }
    return parse(payload);
  }

  async extractEntities(
    request: KgeEntityExtractRequest,
    signal: AbortSignal,
  ): Promise<KgeEntityExtractResponse> {
    const descriptor = this.#descriptor;
    if (descriptor === undefined) {
      throw new KnowledgeGraphConfigurationError(
        'KgeHttpClient.extractEntities requires a loaded descriptor; call loadDescriptor during initialize.',
      );
    }
    assertOperationSupported(descriptor, 'entities.extract');
    return this.postJson(
      KGE_ENTITY_EXTRACT_PATH,
      request,
      signal,
      parseKgeEntityExtractResponse,
    );
  }

  async extractKeywords(
    request: KgeKeywordExtractRequest,
    signal: AbortSignal,
  ): Promise<KgeKeywordExtractResponse> {
    const descriptor = this.#descriptor;
    if (descriptor === undefined) {
      throw new KnowledgeGraphConfigurationError(
        'KgeHttpClient.extractKeywords requires a loaded descriptor; call loadDescriptor during initialize.',
      );
    }
    assertOperationSupported(descriptor, 'keywords.extract');
    return this.postJson(
      KGE_KEYWORD_EXTRACT_PATH,
      request,
      signal,
      parseKgeKeywordExtractResponse,
    );
  }

  async embed(
    request: KgeEmbeddingEmbedRequest,
    signal: AbortSignal,
    expectedDimensions?: number | undefined,
  ): Promise<KgeEmbeddingEmbedResponse> {
    const descriptor = this.#descriptor;
    if (descriptor === undefined) {
      throw new KnowledgeGraphConfigurationError(
        'KgeHttpClient.embed requires a loaded descriptor; call loadDescriptor during initialize.',
      );
    }
    assertOperationSupported(descriptor, 'embeddings.embed');
    return this.postJson(KGE_EMBEDDING_EMBED_PATH, request, signal, (payload) =>
      parseKgeEmbeddingEmbedResponse(payload, expectedDimensions),
    );
  }

  async #buildHeaders(acceptGzip: boolean): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(this.#options.headers ?? {}),
    };
    if (acceptGzip) {
      headers['Accept-Encoding'] = 'gzip';
    }
    if (this.#options.apiKey !== undefined) {
      const value = await this.#options.apiKey.resolve();
      if (value.trim().length === 0) {
        throw new KnowledgeGraphConfigurationError(
          'Knowledge Graph Extraction API key is empty after resolution.',
          {
            context: {
              secretId: this.#options.apiKey.id,
              provider: this.#options.providerKind,
              name: this.#options.providerName,
            },
          },
        );
      }
      headers.Authorization = `Bearer ${value}`;
    }
    return headers;
  }
}
