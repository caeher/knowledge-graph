import {
  assertNotCancelled,
  KnowledgeGraphNotFoundError,
  type ProcessingContext,
  type SourceDocumentPayload,
  type SourceListingEntry,
  type SourceProvider,
} from '@caeher/knowledge-graph-contracts';

import { ConditionalFetcher } from './conditional-fetcher.js';
import { createDocumentPayload } from './document-payload.js';
import {
  decodeHttpApiLocator,
  type HttpApiDocumentLocator,
} from './http-api-locator.js';
import {
  fetchHttpApiPage,
  iterateHttpApiPages,
} from './http-api-pagination.js';
import type { SafeFetchResult } from './safe-fetch.js';
import type {
  HttpApiDocument,
  HttpApiSourceOptions,
} from './web-source-types.js';

const PROVIDER_VERSION = '0.0.0';

interface ListedDocument {
  readonly uri: string;
  readonly document: HttpApiDocument;
  readonly lastModified?: string | undefined;
}

export function createHttpApiSourceProvider(
  options: HttpApiSourceOptions,
): SourceProvider {
  const providerName = options.name ?? 'http-api';
  const fetcher = new ConditionalFetcher(options);
  /** Documentos del último listado: leerlos no repite la petición de su página. */
  const listed = new Map<string, ListedDocument>();

  function documentsOf(
    payload: unknown,
    page: number,
    url: string,
    response: SafeFetchResult,
  ): ListedDocument[] {
    return options
      .transformResponse(payload, { page, url })
      .map((document, index) => ({
        uri:
          document.id === undefined
            ? `${url}#${String(index)}`
            : `${options.url}#${encodeURIComponent(document.id)}`,
        document,
        lastModified: document.modifiedAt ?? response.lastModified,
      }));
  }

  return {
    name: providerName,
    version: PROVIDER_VERSION,
    kind: 'source',
    execution: 'remote',
    capabilities: ['batch', 'incremental', 'remote'],

    async *list(ctx: ProcessingContext): AsyncIterable<SourceListingEntry> {
      assertNotCancelled(ctx);
      listed.clear();
      for await (const page of iterateHttpApiPages(
        options,
        fetcher,
        ctx.signal,
      )) {
        const documents = documentsOf(
          page.payload,
          page.page,
          page.url,
          page.response,
        );
        if (documents.length === 0 && options.pagination?.type === 'query') {
          // Sin enlace a la siguiente, una página vacía marca el final.
          return;
        }
        for (const item of documents) {
          listed.set(item.uri, item);
        }
        const locator: HttpApiDocumentLocator = {
          kind: 'http-api',
          page: page.page,
          url: page.url,
        };
        for (const { uri, document } of documents) {
          yield {
            locator: JSON.stringify({ ...locator, uri }),
            uri,
            mimeType: document.mimeType ?? 'application/json',
            relativePath: document.relativePath,
          };
        }
      }
    },

    async read(
      entry: SourceListingEntry,
      ctx: ProcessingContext,
    ): Promise<SourceDocumentPayload> {
      assertNotCancelled(ctx);
      let item = listed.get(entry.uri);
      if (item === undefined) {
        const { page, url } = decodeHttpApiLocator(entry.locator);
        const { payload, response } = await fetchHttpApiPage(
          options,
          url,
          fetcher,
          ctx.signal,
        );
        item = documentsOf(payload, page, url, response).find(
          ({ uri }) => uri === entry.uri,
        );
      }
      if (item === undefined) {
        throw new KnowledgeGraphNotFoundError(
          'The HTTP API page no longer contains the document.',
        );
      }
      const { document } = item;
      return createDocumentPayload({
        content: document.content,
        mimeType: document.mimeType ?? 'application/json',
        modifiedAt: item.lastModified,
        origin: {
          uri: entry.uri,
          relativePath: document.relativePath,
          sourceProvider: providerName,
        },
        title: document.title,
      });
    },
  };
}
