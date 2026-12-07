import {
  type ProcessingContext,
  type SourceDocumentPayload,
  type SourceListingEntry,
  type SourceProvider,
} from '@knowledge-graph/contracts';
import { sha256Hex } from '@knowledge-graph/graph-model';

import { SourceDocumentCache } from './document-cache.js';
import {
  discoverUrlsByCrawl,
  discoverUrlsFromList,
  discoverUrlsFromSitemap,
} from './discover-urls.js';
import { safeFetch } from './safe-fetch.js';
import type { WebSourceOptions } from './web-source-types.js';
import { decodeWebLocator, encodeWebLocator } from './web-locator.js';

const PROVIDER_VERSION = '0.0.0';

function entryConditionalFromCache(
  cached: ReturnType<SourceDocumentCache['get']>,
): { etag?: string; lastModified?: string } {
  if (cached === undefined) {
    return {};
  }
  return {
    ...(cached.etag !== undefined ? { etag: cached.etag } : {}),
    ...(cached.lastModified !== undefined
      ? { lastModified: cached.lastModified }
      : {}),
  };
}

function mimeTypeFromUrl(url: string): string {
  const pathname = new URL(url).pathname.toLowerCase();
  if (pathname.endsWith('.html') || pathname.endsWith('.htm')) {
    return 'text/html';
  }
  if (pathname.endsWith('.md')) {
    return 'text/markdown';
  }
  return 'text/plain';
}

export function createWebSourceProvider(
  options: WebSourceOptions,
): SourceProvider {
  const providerName = options.name ?? 'web';
  const cache = new SourceDocumentCache();
  const respectRobots = options.respectRobots ?? true;

  const provider: SourceProvider = {
    name: providerName,
    version: PROVIDER_VERSION,
    kind: 'source',
    execution: 'remote',
    capabilities: ['batch', 'incremental', 'remote'],

    async *list(ctx: ProcessingContext): AsyncIterable<SourceListingEntry> {
      const fetchOptions = {
        fetch: options.fetch,
        signal: ctx.signal,
        allowPrivateAddresses: options.allowPrivateAddresses,
        respectRobots,
      };
      const limits = {
        maxPages: options.limits.maxPages,
        maxDepth: options.limits.maxDepth,
      };

      let urls: string[];
      const discovery = options.discovery;
      switch (discovery.mode) {
        case 'urls':
          urls = await discoverUrlsFromList(discovery.urls, limits, {
            ...fetchOptions,
            respectRobots,
          });
          break;
        case 'sitemap': {
          const allowedHostnames = [new URL(discovery.sitemapUrl).hostname];
          urls = await discoverUrlsFromSitemap(discovery.sitemapUrl, limits, {
            ...fetchOptions,
            respectRobots,
            allowedHostnames,
          });
          break;
        }
        case 'crawl':
          urls = await discoverUrlsByCrawl(discovery.seedUrl, limits, {
            ...fetchOptions,
            respectRobots,
            allowedHostnames:
              discovery.allowedHostnames !== undefined
                ? discovery.allowedHostnames
                : [new URL(discovery.seedUrl).hostname],
          });
          break;
        default: {
          const _exhaustive: never = discovery;
          return _exhaustive;
        }
      }

      for (const url of urls) {
        if (ctx.signal.aborted) {
          break;
        }
        const prior = cache.get(url);
        yield {
          locator: encodeWebLocator({
            kind: 'web',
            url,
            ...entryConditionalFromCache(prior),
          }),
          uri: url,
          mimeType: mimeTypeFromUrl(url),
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
      const locator = decodeWebLocator(entry.locator);
      const response = await safeFetch(
        {
          url: locator.url,
          ifNoneMatch: locator.etag,
          ifModifiedSince: locator.lastModified,
        },
        {
          fetch: options.fetch,
          signal: ctx.signal,
          allowPrivateAddresses: options.allowPrivateAddresses,
        },
      );

      if (response.status === 304) {
        const cached = cache.get(entry.uri);
        if (cached !== undefined) {
          return cached.payload;
        }
      }

      if (response.status < 200 || response.status >= 300) {
        throw new Error(
          `Failed to fetch ${locator.url} (status ${String(response.status)}).`,
        );
      }

      const checksum = await sha256Hex(response.body);
      const payload: SourceDocumentPayload = {
        content: response.body,
        mimeType: entry.mimeType ?? mimeTypeFromUrl(locator.url),
        byteLength: Buffer.byteLength(response.body, 'utf8'),
        checksum,
        ...(response.lastModified !== undefined
          ? { modifiedAt: response.lastModified }
          : {}),
        encoding: 'utf-8',
        origin: {
          uri: entry.uri,
          relativePath: new URL(locator.url).pathname,
          sourceProvider: providerName,
        },
        title: new URL(locator.url).pathname.split('/').pop() ?? locator.url,
      };
      cache.remember(entry.uri, {
        payload,
        ...(response.etag !== undefined ? { etag: response.etag } : {}),
        ...(response.lastModified !== undefined
          ? { lastModified: response.lastModified }
          : {}),
      });
      return payload;
    },
  };

  return provider;
}
