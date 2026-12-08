import {
  KnowledgeGraphConfigurationError,
  type ProviderHealthCheckResult,
} from '@caeher/knowledge-graph-contracts';
import { safeFetch } from '@caeher/knowledge-graph-provider-source-web';

import { compressBody, decodeBody } from './compress.js';
import { joinBaseUrl } from './join-base-url.js';
import { mapKgeHttpError, throwIfKgeAborted } from './kge-http-errors.js';
import type { KgeTransportOptions } from './kge-transport-options.js';
import {
  KGE_DESCRIPTOR_PATH,
  KGE_EMBEDDING_EMBED_PATH,
  KGE_ENTITY_EXTRACT_PATH,
  KGE_KEYWORD_EXTRACT_PATH,
  KGE_PROTOCOL_VERSION,
  type KgeOperation,
} from './protocol/constants.js';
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

export interface KgeHttpClientOptions extends KgeTransportOptions {
  readonly clientProtocolVersion?: string | undefined;
  readonly providerKind: string;
  readonly providerName: string;
}

export class KgeHttpClient {
  readonly #options: KgeHttpClientOptions;
  #descriptor: KgeDescriptor | undefined;

  constructor(options: KgeHttpClientOptions) {
    this.#options = options;
  }

  get descriptor(): KgeDescriptor | undefined {
    return this.#descriptor;
  }

  async loadDescriptor(signal: AbortSignal): Promise<KgeDescriptor> {
    const payload = await this.#request(KGE_DESCRIPTOR_PATH, signal);
    this.#descriptor = parseKgeDescriptor(
      payload,
      this.#options.clientProtocolVersion ?? KGE_PROTOCOL_VERSION,
    );
    return this.#descriptor;
  }

  /** Descriptor del servicio, cargado la primera vez, tras comprobar la operación. */
  async requireOperation(
    operation: KgeOperation,
    signal: AbortSignal,
  ): Promise<KgeDescriptor> {
    const descriptor = this.#descriptor ?? (await this.loadDescriptor(signal));
    assertOperationSupported(descriptor, operation);
    return descriptor;
  }

  async checkHealth(
    operation: KgeOperation,
  ): Promise<ProviderHealthCheckResult> {
    try {
      const descriptor = await this.loadDescriptor(
        new AbortController().signal,
      );
      assertOperationSupported(descriptor, operation);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async postJson<T>(
    path: string,
    body: unknown,
    signal: AbortSignal,
    parse: (payload: unknown) => T,
  ): Promise<T> {
    return parse(await this.#request(path, signal, JSON.stringify(body)));
  }

  async extractEntities(
    request: KgeEntityExtractRequest,
    signal: AbortSignal,
  ): Promise<KgeEntityExtractResponse> {
    await this.requireOperation('entities.extract', signal);
    return this.postJson(KGE_ENTITY_EXTRACT_PATH, request, signal, (payload) =>
      parseKgeEntityExtractResponse(payload, request),
    );
  }

  async extractKeywords(
    request: KgeKeywordExtractRequest,
    signal: AbortSignal,
  ): Promise<KgeKeywordExtractResponse> {
    await this.requireOperation('keywords.extract', signal);
    return this.postJson(KGE_KEYWORD_EXTRACT_PATH, request, signal, (payload) =>
      parseKgeKeywordExtractResponse(payload, request),
    );
  }

  async embed(
    request: KgeEmbeddingEmbedRequest,
    signal: AbortSignal,
    expectedDimensions?: number | undefined,
  ): Promise<KgeEmbeddingEmbedResponse> {
    await this.requireOperation('embeddings.embed', signal);
    return this.postJson(KGE_EMBEDDING_EMBED_PATH, request, signal, (payload) =>
      parseKgeEmbeddingEmbedResponse(
        payload,
        request.items.length,
        expectedDimensions,
      ),
    );
  }

  async #request(
    path: string,
    signal: AbortSignal,
    json?: string | undefined,
  ): Promise<unknown> {
    const { providerKind, providerName } = this.#options;
    throwIfKgeAborted(signal, 'HTTP request aborted before send.');
    const compress =
      json !== undefined && this.#options.compressRequestBodies === true;
    const headers = await this.#buildHeaders(
      this.#options.acceptCompressedResponses === true,
    );
    if (json !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (compress) {
      headers['Content-Encoding'] = 'gzip';
    }
    const response = await safeFetch(
      {
        url: joinBaseUrl(this.#options.baseUrl, path),
        method: json === undefined ? 'GET' : 'POST',
        headers,
        body: compress ? compressBody(json) : json,
      },
      {
        fetch: this.#options.fetch,
        signal,
        allowPrivateAddresses: this.#options.allowPrivateAddresses,
      },
    );
    const fail = (status: number, text: string, cause?: unknown): never =>
      mapKgeHttpError(
        providerKind,
        providerName,
        status,
        text,
        response.headers,
        cause,
      );
    let text = '';
    try {
      text = decodeBody(response.bytes);
    } catch (cause) {
      fail(502, text, cause);
    }
    if (response.status < 200 || response.status >= 300) {
      fail(response.status, text);
    }
    try {
      return JSON.parse(text) as unknown;
    } catch (cause) {
      return fail(502, text, cause);
    }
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
