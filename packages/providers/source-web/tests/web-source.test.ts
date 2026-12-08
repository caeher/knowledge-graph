import type { ProcessingContext } from '@caeher/knowledge-graph-contracts';
import {
  KnowledgeGraphValidationError,
  serializeForLog,
} from '@caeher/knowledge-graph-contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { createHttpApiSourceProvider } from '../src/create-http-api-source-provider.js';
import { createWebSourceProvider } from '../src/create-web-source-provider.js';
import { assertUrlAllowedForFetch } from '../src/ssrf-guard.js';
import { startTestHttpServer } from './test-http-server.js';

const servers: Array<{ close: () => Promise<void> }> = [];

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop();
    if (server !== undefined) {
      await server.close();
    }
  }
});

const testContext: ProcessingContext = {
  signal: new AbortController().signal,
  workspace: { root: 'test' },
  executionId: 'exec-test',
  logger: {
    debug() {},
    info() {},
    warn() {},
    error() {},
  },
};

describe('createWebSourceProvider', () => {
  it('respects crawl limits and robots.txt', async () => {
    const server = await startTestHttpServer((request, response) => {
      const url = request.url ?? '/';
      if (url === '/robots.txt') {
        response.writeHead(200, { 'Content-Type': 'text/plain' });
        response.end('User-agent: *\nDisallow: /secret\n');
        return;
      }
      if (url === '/public/a.html') {
        response.writeHead(200, { 'Content-Type': 'text/html' });
        response.end(
          '<html><a href="/public/b.html">b</a><a href="/secret/x.html">x</a></html>',
        );
        return;
      }
      if (url === '/public/b.html') {
        response.writeHead(200, { 'Content-Type': 'text/html' });
        response.end('<html><a href="/public/c.html">c</a></html>');
        return;
      }
      if (url === '/public/c.html') {
        response.writeHead(200, { 'Content-Type': 'text/html' });
        response.end('<html>c</html>');
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(server);

    const provider = createWebSourceProvider({
      allowPrivateAddresses: true,
      discovery: {
        mode: 'crawl',
        seedUrl: `${server.origin}/public/a.html`,
      },
      limits: { maxPages: 2, maxDepth: 3 },
      respectRobots: true,
    });

    const urls: string[] = [];
    for await (const entry of provider.list(testContext)) {
      urls.push(entry.uri);
    }

    expect(urls).toHaveLength(2);
    expect(urls.every((url) => !url.includes('/secret/'))).toBe(true);
  });

  it('blocks redirects to private hosts', async () => {
    expect(() =>
      assertUrlAllowedForFetch('http://10.0.0.55/private', {}),
    ).toThrow(KnowledgeGraphValidationError);

    const provider = createWebSourceProvider({
      discovery: {
        mode: 'urls',
        urls: ['http://example.test/redirect'],
      },
      limits: { maxPages: 1, maxDepth: 0 },
      fetch: async (input) => {
        const url = String(input);
        if (url.endsWith('/redirect')) {
          return new Response(null, {
            status: 302,
            headers: { Location: 'http://10.0.0.55/private' },
          });
        }
        return Response.error();
      },
    });

    let redirectEntry;
    for await (const entry of provider.list(testContext)) {
      redirectEntry = entry;
      break;
    }
    await expect(
      provider.read(redirectEntry!, testContext),
    ).rejects.toBeInstanceOf(KnowledgeGraphValidationError);
  });

  it('uses conditional headers after the first read', async () => {
    let reads = 0;
    const server = await startTestHttpServer((request, response) => {
      const url = request.url ?? '/';
      if (url !== '/doc') {
        response.writeHead(404);
        response.end();
        return;
      }
      reads += 1;
      if (request.headers['if-none-match'] === '"v1"') {
        response.writeHead(304, { ETag: '"v1"' });
        response.end();
        return;
      }
      response.writeHead(200, {
        'Content-Type': 'text/plain',
        ETag: '"v1"',
      });
      response.end('hello');
    });
    servers.push(server);

    const provider = createWebSourceProvider({
      allowPrivateAddresses: true,
      discovery: { mode: 'urls', urls: [`${server.origin}/doc`] },
      limits: { maxPages: 1, maxDepth: 0 },
      respectRobots: false,
    });

    let firstEntry;
    for await (const entry of provider.list(testContext)) {
      firstEntry = entry;
      break;
    }
    const firstRead = await provider.read(firstEntry!, testContext);
    expect(firstRead.content).toBe('hello');

    let secondEntry;
    for await (const entry of provider.list(testContext)) {
      secondEntry = entry;
      break;
    }
    const secondRead = await provider.read(secondEntry!, testContext);
    expect(secondRead.content).toBe('hello');
    expect(reads).toBeGreaterThanOrEqual(2);
    expect(
      server.requests.some(
        (request) => request.headers['if-none-match'] === '"v1"',
      ),
    ).toBe(true);
  });
});

describe('createHttpApiSourceProvider', () => {
  it('paginates API responses and keeps secrets out of serialized errors', async () => {
    const server = await startTestHttpServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      const page = url.searchParams.get('page');
      if (page === '1') {
        response.writeHead(200, {
          'Content-Type': 'application/json',
          Link: '</api?page=2>; rel="next"',
        });
        response.end(
          JSON.stringify({
            items: [{ body: 'one', title: 'One' }],
          }),
        );
        return;
      }
      if (page === '2') {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({
            items: [{ body: 'two', title: 'Two' }],
          }),
        );
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(server);

    const provider = createHttpApiSourceProvider({
      allowPrivateAddresses: true,
      url: `${server.origin}/api?page=1`,
      pagination: { type: 'link-header', maxPages: 2 },
      headers: { Authorization: 'Bearer gh-secret-token' },
      transformResponse: (payload) => {
        const items = (payload as { items: { body: string; title: string }[] })
          .items;
        return items.map((item) => ({
          content: item.body,
          title: item.title,
          mimeType: 'text/plain',
        }));
      },
    });

    const listed: string[] = [];
    for await (const entry of provider.list(testContext)) {
      listed.push(entry.uri);
      const document = await provider.read(entry, testContext);
      expect(document.content).toMatch(/one|two/);
    }
    expect(listed).toHaveLength(2);

    const serialized = serializeForLog({
      headers: { Authorization: 'Bearer gh-secret-token' },
    });
    expect(serialized).not.toContain('gh-secret-token');
  });
});
