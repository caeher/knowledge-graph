import {
  assertNotCancelled,
  KnowledgeGraphValidationError,
  mimeTypeFromPath,
  type ProcessingContext,
  type SourceDocumentPayload,
  type SourceListingEntry,
  type SourceProvider,
} from '@caeher/knowledge-graph-contracts';

import { ConditionalFetcher } from './conditional-fetcher.js';
import { discoverUrls, WEB_REQUEST_HEADERS } from './discover-urls.js';
import { createDocumentPayload } from './document-payload.js';
import { assertSuccessfulResponse } from './safe-fetch.js';
import { assertUrlAllowedForFetch } from './ssrf-guard.js';
import { decodeWebLocator, type WebDocumentLocator } from './web-locator.js';
import type { WebSourceOptions } from './web-source-types.js';

const PROVIDER_VERSION = '0.0.0';

function assertOptions(options: WebSourceOptions): void {
  const issues = (['maxPages', 'maxDepth'] as const)
    .filter(
      (key) =>
        !Number.isSafeInteger(options.limits[key]) || options.limits[key] < 0,
    )
    .map((key) => ({
      path: `limits.${key}`,
      reason: 'Expected a non-negative integer.',
    }));
  const { discovery } = options;
  if (
    discovery.mode === 'crawl' &&
    URL.canParse(discovery.seedUrl) &&
    discovery.allowedHostnames?.includes(
      new URL(discovery.seedUrl).hostname,
    ) === false
  ) {
    issues.push({
      path: 'discovery.seedUrl',
      reason: 'Seed URL hostname is not in allowedHostnames.',
    });
  }
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }
  const urls =
    discovery.mode === 'urls'
      ? discovery.urls
      : [discovery.mode === 'crawl' ? discovery.seedUrl : discovery.sitemapUrl];
  for (const url of urls) {
    assertUrlAllowedForFetch(url, options);
  }
}

export function createWebSourceProvider(
  options: WebSourceOptions,
): SourceProvider {
  assertOptions(options);
  const providerName = options.name ?? 'web';
  const fetcher = new ConditionalFetcher(options);

  return {
    name: providerName,
    version: PROVIDER_VERSION,
    kind: 'source',
    execution: 'remote',
    capabilities: ['batch', 'incremental', 'remote'],

    async *list(ctx: ProcessingContext): AsyncIterable<SourceListingEntry> {
      assertNotCancelled(ctx);
      for await (const url of discoverUrls(options.discovery, {
        fetcher,
        signal: ctx.signal,
        respectRobots: options.respectRobots ?? true,
        limits: options.limits,
      })) {
        const locator: WebDocumentLocator = { kind: 'web', url };
        yield {
          locator: JSON.stringify(locator),
          uri: url,
          mimeType: mimeTypeFromPath(new URL(url).pathname),
        };
      }
    },

    async read(
      entry: SourceListingEntry,
      ctx: ProcessingContext,
    ): Promise<SourceDocumentPayload> {
      assertNotCancelled(ctx);
      const { url } = decodeWebLocator(entry.locator);
      const response = await fetcher.fetch(
        { url, headers: WEB_REQUEST_HEADERS },
        ctx.signal,
      );
      assertSuccessfulResponse(response, 'Web document');
      const { hostname, pathname } = new URL(url);
      return createDocumentPayload({
        content: response.body,
        // Lo que declara el servidor prevalece sobre la extensión.
        mimeType: response.mimeType ?? entry.mimeType ?? 'text/plain',
        byteLength: response.bytes.byteLength,
        modifiedAt: response.lastModified,
        encoding: response.encoding,
        origin: {
          uri: entry.uri,
          relativePath: pathname,
          sourceProvider: providerName,
        },
        title: pathname.split('/').filter(Boolean).pop() ?? hostname,
      });
    },
  };
}
