import { assertNotCancelled } from '@caeher/knowledge-graph-contracts';

import type { ConditionalFetcher } from './conditional-fetcher.js';
import {
  ALLOW_ALL,
  DISALLOW_ALL,
  isAllowedByRobots,
  parseRobotsTxt,
  ROBOTS_USER_AGENT,
  type RobotsRules,
} from './robots.js';
import { assertSuccessfulResponse } from './safe-fetch.js';
import type { WebCrawlLimits, WebDiscoveryMode } from './web-source-types.js';

/** Índices de sitemap: cuántos archivos se leen como máximo. */
const MAX_SITEMAPS = 50;

export const WEB_REQUEST_HEADERS = { 'User-Agent': ROBOTS_USER_AGENT };

export interface DiscoverUrlsOptions {
  readonly fetcher: ConditionalFetcher;
  readonly signal: AbortSignal;
  readonly respectRobots: boolean;
  readonly limits: WebCrawlLimits;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&(?:apos|#39);/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&(?:amp|#38);/g, '&');
}

function parseHttpUrl(value: string, base?: string): URL | undefined {
  if (!URL.canParse(value, base)) {
    return undefined;
  }
  const url = new URL(value, base);
  url.hash = '';
  return url.protocol === 'http:' || url.protocol === 'https:'
    ? url
    : undefined;
}

function extractSitemapLocations(xml: string): string[] {
  return Array.from(
    xml.matchAll(
      /<(?:\w+:)?loc>\s*(?:<!\[CDATA\[)?([^<\]]+)(?:\]\]>)?\s*<\//gi,
    ),
    (match) => decodeEntities(match[1]!.trim()),
  );
}

function attributeValues(html: string, tag: 'a' | 'base'): string[] {
  const pattern = new RegExp(
    `<${tag}\\s(?:[^>]{0,2000}?\\s)?href\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
    'gi',
  );
  return Array.from(html.matchAll(pattern), (match) =>
    decodeEntities((match[1] ?? match[2] ?? match[3] ?? '').trim()),
  );
}

function extractHtmlLinks(html: string, pageUrl: string): URL[] {
  const declaredBase = attributeValues(html, 'base')[0];
  const base =
    (declaredBase === undefined
      ? undefined
      : parseHttpUrl(declaredBase, pageUrl)?.toString()) ?? pageUrl;
  return attributeValues(html, 'a').flatMap(
    (href) => parseHttpUrl(href, base) ?? [],
  );
}

class RobotsGate {
  readonly #byOrigin = new Map<string, Promise<RobotsRules>>();

  constructor(private readonly options: DiscoverUrlsOptions) {}

  async allows(url: URL): Promise<boolean> {
    if (!this.options.respectRobots) {
      return true;
    }
    let rules = this.#byOrigin.get(url.origin);
    if (rules === undefined) {
      rules = this.#load(url.origin);
      this.#byOrigin.set(url.origin, rules);
    }
    return isAllowedByRobots(url, await rules);
  }

  async #load(origin: string): Promise<RobotsRules> {
    const { fetcher, signal } = this.options;
    try {
      const response = await fetcher.fetch(
        { url: `${origin}/robots.txt`, headers: WEB_REQUEST_HEADERS },
        signal,
      );
      if (response.status >= 500) {
        // RFC 9309: si el servidor falla no se conocen las reglas.
        return DISALLOW_ALL;
      }
      return response.status >= 200 && response.status < 300
        ? parseRobotsTxt(response.body)
        : ALLOW_ALL;
    } catch {
      assertNotCancelled({ signal });
      // Sin conexión con el host, leer la página mostrará el error real.
      return ALLOW_ALL;
    }
  }
}

async function* candidatesFromSitemap(
  sitemapUrl: string,
  options: DiscoverUrlsOptions,
): AsyncGenerator<URL> {
  const hostname = new URL(sitemapUrl).hostname;
  const pending = [sitemapUrl];
  const seen = new Set(pending);
  for (let index = 0; index < pending.length; index += 1) {
    const response = await options.fetcher.fetch(
      { url: pending[index]!, headers: WEB_REQUEST_HEADERS },
      options.signal,
    );
    assertSuccessfulResponse(response, 'Sitemap');
    const locations = extractSitemapLocations(response.body)
      .flatMap((location) => parseHttpUrl(location) ?? [])
      .filter((url) => url.hostname === hostname);
    if (!/<(?:\w+:)?sitemapindex[\s>]/i.test(response.body)) {
      yield* locations;
      continue;
    }
    for (const url of locations) {
      if (pending.length < MAX_SITEMAPS && !seen.has(url.toString())) {
        seen.add(url.toString());
        pending.push(url.toString());
      }
    }
  }
}

async function* crawl(
  discovery: Extract<WebDiscoveryMode, { mode: 'crawl' }>,
  options: DiscoverUrlsOptions,
): AsyncGenerator<string> {
  const { limits, fetcher, signal } = options;
  const robots = new RobotsGate(options);
  const seed = parseHttpUrl(discovery.seedUrl)!;
  const hosts = new Set(discovery.allowedHostnames ?? [seed.hostname]);
  const queue = [{ url: seed, depth: 0 }];
  const seen = new Set([seed.toString()]);
  const yielded = new Set<string>();
  let requests = 0;

  for (let index = 0; index < queue.length; index += 1) {
    if (requests >= limits.maxPages) {
      return;
    }
    const { url, depth } = queue[index]!;
    if (!hosts.has(url.hostname) || !(await robots.allows(url))) {
      continue;
    }
    requests += 1;
    const response = await fetcher.fetch(
      { url: url.toString(), headers: WEB_REQUEST_HEADERS },
      signal,
    );
    // Una redirección puede salir del dominio o llevar a una página ya vista.
    const final = parseHttpUrl(response.url)!;
    if (
      response.status !== 200 ||
      !hosts.has(final.hostname) ||
      yielded.has(final.toString()) ||
      (final.toString() !== url.toString() && !(await robots.allows(final)))
    ) {
      continue;
    }
    seen.add(final.toString());
    yielded.add(final.toString());
    yield final.toString();

    if (
      depth >= limits.maxDepth ||
      !/^(?:text\/html|application\/xhtml\+xml)$/.test(response.mimeType ?? '')
    ) {
      continue;
    }
    for (const link of extractHtmlLinks(response.body, response.url)) {
      const key = link.toString();
      if (!seen.has(key) && hosts.has(link.hostname)) {
        seen.add(key);
        queue.push({ url: link, depth: depth + 1 });
      }
    }
  }
}

/** Descubre URL de forma perezosa, sin superar nunca `limits.maxPages`. */
export async function* discoverUrls(
  discovery: WebDiscoveryMode,
  options: DiscoverUrlsOptions,
): AsyncGenerator<string> {
  if (discovery.mode === 'crawl') {
    yield* crawl(discovery, options);
    return;
  }
  const robots = new RobotsGate(options);
  const candidates =
    discovery.mode === 'sitemap'
      ? candidatesFromSitemap(discovery.sitemapUrl, options)
      : discovery.urls.map((url) => new URL(url));
  const yielded = new Set<string>();
  if (options.limits.maxPages === 0) {
    return;
  }
  for await (const url of candidates) {
    const key = url.toString();
    if (yielded.has(key) || !(await robots.allows(url))) {
      continue;
    }
    yielded.add(key);
    yield key;
    if (yielded.size >= options.limits.maxPages) {
      return;
    }
  }
}
