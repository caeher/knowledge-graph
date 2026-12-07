import type { FetchLike } from './safe-fetch.js';
import { safeFetch } from './safe-fetch.js';
import { isPathAllowedByRobots, parseRobotsTxt } from './robots.js';
import type { SsrfGuardOptions } from './ssrf-guard.js';

export interface CrawlLimits {
  readonly maxPages: number;
  readonly maxDepth: number;
}

export interface DiscoverUrlsOptions extends SsrfGuardOptions {
  readonly fetch?: FetchLike | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly respectRobots?: boolean | undefined;
  readonly allowedHostnames?: readonly string[] | undefined;
}

function hostnameAllowed(
  url: URL,
  allowed: readonly string[] | undefined,
): boolean {
  if (allowed === undefined || allowed.length === 0) {
    return true;
  }
  return allowed.includes(url.hostname);
}

function extractSitemapLocations(xml: string): string[] {
  const locations: string[] = [];
  const pattern = /<loc>\s*([^<]+?)\s*<\/loc>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) {
    const loc = match[1]?.trim();
    if (loc !== undefined && loc !== '') {
      locations.push(loc);
    }
  }
  return locations;
}

function extractHtmlLinks(html: string, baseUrl: string): string[] {
  const links: string[] = [];
  const pattern = /<a\s[^>]*href\s*=\s*["']([^"'#][^"']*)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const href = match[1]?.trim();
    if (href === undefined || href === '') {
      continue;
    }
    try {
      const resolved = new URL(href, baseUrl);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        links.push(resolved.toString());
      }
    } catch {
      continue;
    }
  }
  return links;
}

async function loadRobotsForOrigin(
  originUrl: URL,
  options: DiscoverUrlsOptions,
): Promise<ReturnType<typeof parseRobotsTxt> | undefined> {
  if (options.respectRobots === false) {
    return undefined;
  }
  const robotsUrl = new URL('/robots.txt', originUrl).toString();
  try {
    const response = await safeFetch({ url: robotsUrl }, options);
    if (response.status >= 200 && response.status < 300) {
      return parseRobotsTxt(response.body);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function pathAllowed(
  url: URL,
  robots: ReturnType<typeof parseRobotsTxt> | undefined,
): boolean {
  if (robots === undefined) {
    return true;
  }
  return isPathAllowedByRobots(url.pathname, robots);
}

export async function discoverUrlsFromList(
  seeds: readonly string[],
  limits: CrawlLimits,
  _options: DiscoverUrlsOptions,
): Promise<string[]> {
  void _options;
  return seeds.slice(0, limits.maxPages);
}

export async function discoverUrlsFromSitemap(
  sitemapUrl: string,
  limits: CrawlLimits,
  options: DiscoverUrlsOptions,
): Promise<string[]> {
  const response = await safeFetch({ url: sitemapUrl }, options);
  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `Sitemap request failed with status ${String(response.status)}.`,
    );
  }
  const locations = extractSitemapLocations(response.body);
  const sitemapOrigin = new URL(sitemapUrl);
  const robots = await loadRobotsForOrigin(sitemapOrigin, options);
  const selected: string[] = [];
  for (const loc of locations) {
    if (selected.length >= limits.maxPages) {
      break;
    }
    let url: URL;
    try {
      url = new URL(loc);
    } catch {
      continue;
    }
    if (!hostnameAllowed(url, options.allowedHostnames)) {
      continue;
    }
    if (!pathAllowed(url, robots)) {
      continue;
    }
    selected.push(url.toString());
  }
  return selected;
}

export async function discoverUrlsByCrawl(
  seedUrl: string,
  limits: CrawlLimits,
  options: DiscoverUrlsOptions,
): Promise<string[]> {
  const seed = new URL(seedUrl);
  if (!hostnameAllowed(seed, options.allowedHostnames)) {
    throw new Error('Seed URL hostname is not in allowedHostnames.');
  }
  const robots = await loadRobotsForOrigin(seed, options);
  const allowedHosts =
    options.allowedHostnames !== undefined &&
    options.allowedHostnames.length > 0
      ? new Set(options.allowedHostnames)
      : new Set([seed.hostname]);

  const visited = new Set<string>();
  const queue: Array<{ url: string; depth: number }> = [
    { url: seed.toString(), depth: 0 },
  ];
  const collected: string[] = [];

  while (queue.length > 0 && collected.length < limits.maxPages) {
    const next = queue.shift();
    if (next === undefined) {
      break;
    }
    if (next.depth > limits.maxDepth) {
      continue;
    }
    if (visited.has(next.url)) {
      continue;
    }
    visited.add(next.url);

    let current: URL;
    try {
      current = new URL(next.url);
    } catch {
      continue;
    }
    if (!allowedHosts.has(current.hostname)) {
      continue;
    }
    if (!pathAllowed(current, robots)) {
      continue;
    }

    const response = await safeFetch({ url: next.url }, options);
    if (response.status < 200 || response.status >= 300) {
      continue;
    }

    collected.push(next.url);

    if (next.depth >= limits.maxDepth) {
      continue;
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('text/html')) {
      continue;
    }

    for (const link of extractHtmlLinks(response.body, next.url)) {
      if (collected.length + queue.length >= limits.maxPages * 4) {
        break;
      }
      queue.push({ url: link, depth: next.depth + 1 });
    }
  }

  return collected.slice(0, limits.maxPages);
}
