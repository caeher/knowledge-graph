import {
  type ProcessingContext,
  type SourceDocumentPayload,
  type SourceListingEntry,
  type SourceProvider,
} from '@knowledge-graph/contracts';
import { sha256Hex } from '@knowledge-graph/graph-model';

import { SourceDocumentCache } from './document-cache.js';
import {
  decodeHttpApiLocator,
  encodeHttpApiLocator,
} from './http-api-locator.js';
import { iterateHttpApiPages } from './http-api-pagination.js';
import { safeFetch } from './safe-fetch.js';
import type { HttpApiSourceOptions } from './web-source-types.js';

const PROVIDER_VERSION = '0.0.0';

interface ListedHttpApiDocument {
  readonly locator: HttpApiLocatorFields;
  readonly uri: string;
  readonly mimeType: string;
  readonly title?: string | undefined;
  readonly relativePath?: string | undefined;
}

interface HttpApiLocatorFields {
  readonly page: number;
  readonly url: string;
  readonly documentIndex: number;
  readonly etag?: string | undefined;
  readonly lastModified?: string | undefined;
}

export function createHttpApiSourceProvider(
  options: HttpApiSourceOptions,
): SourceProvider {
  const providerName = options.name ?? 'http-api';
  const cache = new SourceDocumentCache();
  const listedDocuments: ListedHttpApiDocument[] = [];

  async function materializeListing(ctx: ProcessingContext): Promise<void> {
    if (listedDocuments.length > 0) {
      return;
    }
    const fetchOptions = {
      fetch: options.fetch,
      signal: ctx.signal,
      allowPrivateAddresses: options.allowPrivateAddresses,
    };

    for await (const page of iterateHttpApiPages(
      options.url,
      options.pagination,
      {
        method: options.method,
        headers: options.headers,
        body: options.body,
      },
      fetchOptions,
    )) {
      if (page.status < 200 || page.status >= 300) {
        throw new Error(
          `HTTP API page ${String(page.page)} failed with status ${String(page.status)}.`,
        );
      }
      const payload = JSON.parse(page.body) as unknown;
      const documents = options.transformResponse(payload, {
        page: page.page,
        url: page.url,
      });

      documents.forEach((document, documentIndex) => {
        const uri = `${page.url}#${String(documentIndex)}`;
        const locator: HttpApiLocatorFields = {
          page: page.page,
          url: page.url,
          documentIndex,
          ...(page.etag !== undefined ? { etag: page.etag } : {}),
          ...(page.lastModified !== undefined
            ? { lastModified: page.lastModified }
            : {}),
        };
        listedDocuments.push({
          locator,
          uri,
          mimeType: document.mimeType ?? 'application/json',
          ...(document.title !== undefined ? { title: document.title } : {}),
          ...(document.relativePath !== undefined
            ? { relativePath: document.relativePath }
            : {}),
        });
      });
    }
  }

  async function loadDocumentFromPage(
    locator: HttpApiLocatorFields,
    ctx: ProcessingContext,
    conditional?: { readonly etag?: string; readonly lastModified?: string },
  ): Promise<
    | {
        readonly status: 200;
        readonly content: string;
        readonly etag?: string;
        readonly lastModified?: string;
      }
    | { readonly status: 304 }
  > {
    const response = await safeFetch(
      {
        url: locator.url,
        method: options.method,
        headers: options.headers,
        body: options.body,
        ...(conditional?.etag !== undefined
          ? { ifNoneMatch: conditional.etag }
          : {}),
        ...(conditional?.lastModified !== undefined
          ? { ifModifiedSince: conditional.lastModified }
          : {}),
      },
      {
        fetch: options.fetch,
        signal: ctx.signal,
        allowPrivateAddresses: options.allowPrivateAddresses,
      },
    );

    if (response.status === 304) {
      return { status: 304 };
    }

    if (response.status < 200 || response.status >= 300) {
      throw new Error(
        `HTTP API document request failed with status ${String(response.status)}.`,
      );
    }

    const payload = JSON.parse(response.body) as unknown;
    const documents = options.transformResponse(payload, {
      page: locator.page,
      url: locator.url,
    });
    const document = documents[locator.documentIndex];
    if (document === undefined) {
      throw new Error('Document index out of range for HTTP API page.');
    }
    return {
      status: 200,
      content: document.content,
      ...(response.etag !== undefined ? { etag: response.etag } : {}),
      ...(response.lastModified !== undefined
        ? { lastModified: response.lastModified }
        : {}),
    };
  }

  const provider: SourceProvider = {
    name: providerName,
    version: PROVIDER_VERSION,
    kind: 'source',
    execution: 'remote',
    capabilities: ['batch', 'incremental', 'remote'],

    async *list(ctx: ProcessingContext): AsyncIterable<SourceListingEntry> {
      await materializeListing(ctx);
      for (const item of listedDocuments) {
        const prior = cache.get(item.uri);
        const locatorFields = item.locator;
        yield {
          locator: encodeHttpApiLocator({
            kind: 'http-api',
            ...locatorFields,
            ...(prior?.etag !== undefined ? { etag: prior.etag } : {}),
            ...(prior?.lastModified !== undefined
              ? { lastModified: prior.lastModified }
              : {}),
          }),
          uri: item.uri,
          mimeType: item.mimeType,
          ...(item.relativePath !== undefined
            ? { relativePath: item.relativePath }
            : {}),
          ...(prior?.payload.modifiedAt !== undefined
            ? { modifiedAt: prior.payload.modifiedAt }
            : {}),
          ...(prior?.payload.checksum !== undefined
            ? { checksum: prior.payload.checksum }
            : {}),
        };
      }
    },

    async read(
      entry: SourceListingEntry,
      ctx: ProcessingContext,
    ): Promise<SourceDocumentPayload> {
      await materializeListing(ctx);
      const locator = decodeHttpApiLocator(entry.locator);
      const listed = listedDocuments.find((item) => item.uri === entry.uri);

      const loaded = await loadDocumentFromPage(locator, ctx, {
        ...(locator.etag !== undefined ? { etag: locator.etag } : {}),
        ...(locator.lastModified !== undefined
          ? { lastModified: locator.lastModified }
          : {}),
      });

      if (loaded.status === 304) {
        const cached = cache.get(entry.uri);
        if (cached !== undefined) {
          return cached.payload;
        }
        throw new Error(
          'Document not modified and no cached payload is available.',
        );
      }

      const checksum = await sha256Hex(loaded.content);
      const result: SourceDocumentPayload = {
        content: loaded.content,
        mimeType: entry.mimeType ?? listed?.mimeType ?? 'application/json',
        byteLength: Buffer.byteLength(loaded.content, 'utf8'),
        checksum,
        ...(loaded.lastModified !== undefined
          ? { modifiedAt: loaded.lastModified }
          : {}),
        encoding: 'utf-8',
        origin: {
          uri: entry.uri,
          ...(listed?.relativePath !== undefined
            ? { relativePath: listed.relativePath }
            : entry.relativePath !== undefined
              ? { relativePath: entry.relativePath }
              : {}),
          sourceProvider: providerName,
        },
        ...(listed?.title !== undefined ? { title: listed.title } : {}),
      };
      cache.remember(entry.uri, {
        payload: result,
        ...(loaded.etag !== undefined ? { etag: loaded.etag } : {}),
        ...(loaded.lastModified !== undefined
          ? { lastModified: loaded.lastModified }
          : {}),
      });
      return result;
    },
  };

  return provider;
}
