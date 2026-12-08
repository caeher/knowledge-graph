import type {
  SourceListingEntry,
  SourceProvider,
} from '@caeher/knowledge-graph-contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { isAllowedByRobots, parseRobotsTxt } from '../src/robots.js';
import {
  assertUrlAllowedForFetch,
  createHttpApiSourceProvider,
  createWebSourceProvider,
  parseLinkHeaderNext,
  safeFetch,
} from '../src/index.js';
import {
  startTestHttpServer,
  type TestHttpServer,
} from './test-http-server.js';

const servers: TestHttpServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function serve(...args: Parameters<typeof startTestHttpServer>) {
  const server = await startTestHttpServer(...args);
  servers.push(server);
  return server;
}

const noop = () => undefined;
const ctx = {
  signal: new AbortController().signal,
  workspace: { root: 'w' },
  executionId: 'e',
  logger: { debug: noop, info: noop, warn: noop, error: noop },
};

async function listAll(provider: SourceProvider) {
  const entries: SourceListingEntry[] = [];
  for await (const entry of provider.list(ctx)) {
    entries.push(entry);
  }
  return entries;
}

async function readAllFrom(provider: SourceProvider) {
  const entries = await listAll(provider);
  return Promise.all(entries.map((entry) => provider.read(entry, ctx)));
}

describe('protección SSRF', () => {
  it.each([
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:a00:1]/',
    'http://[64:ff9b::a00:1]/',
    'http://[fd00::1]/',
    'http://[fe90::1]/',
    'http://localhost./',
    'http://a.localhost/',
    'http://2130706433/',
    'http://0x7f.1/',
    'http://100.64.0.1/',
    'http://224.0.0.1/',
    'http://metadata.google.internal/',
    'file:///etc/passwd',
  ])('bloquea %s', (url) => {
    expect(() => assertUrlAllowedForFetch(url, {})).toThrow();
  });

  it.each([
    'https://example.com/',
    'http://8.8.8.8/',
    'http://[2606:4700::1111]/',
    'https://fdic.gov/',
  ])('permite %s', (url) => {
    expect(() => assertUrlAllowedForFetch(url, {})).not.toThrow();
  });

  it('no envía credenciales a otro origen', async () => {
    const target = await serve((_request, response) => response.end('ok'));
    const origin = await serve((_request, response) => {
      response.writeHead(302, { Location: `${target.origin}/x` });
      response.end();
    });
    await safeFetch(
      {
        url: origin.origin,
        headers: { Authorization: 'Bearer s', 'X-Api-Key': 's', Accept: '*/*' },
      },
      { allowPrivateAddresses: true },
    );
    const { headers } = target.requests[0]!;
    expect(headers.authorization).toBeUndefined();
    expect(headers['x-api-key']).toBeUndefined();
    expect(headers.accept).toBe('*/*');
  });

  it('limita el tamaño de la respuesta', async () => {
    const server = await serve((_request, response) =>
      response.end('x'.repeat(5_000)),
    );
    await expect(
      safeFetch(
        { url: server.origin },
        { allowPrivateAddresses: true, maxBodyBytes: 1_000 },
      ),
    ).rejects.toThrow(/exceeds/);
  });
});

describe('robots.txt', () => {
  const allowed = (robots: string, path: string) =>
    isAllowedByRobots(new URL(path, 'https://x.test'), parseRobotsTxt(robots));

  it('interpreta grupos, Allow y comodines', () => {
    const robots = [
      'User-agent: other',
      'User-agent: *',
      'Disallow: /private',
      'Allow: /private/ok',
      'Disallow: /*.pdf$',
      'User-agent: bad',
      'Disallow: /',
    ].join('\n');
    expect(allowed(robots, '/private/a')).toBe(false);
    expect(allowed(robots, '/private/ok/a')).toBe(true);
    expect(allowed(robots, '/a/b.pdf')).toBe(false);
    expect(allowed(robots, '/a/b.pdf?x=1')).toBe(true);
    expect(allowed(robots, '/')).toBe(true);
    expect(
      allowed(`${robots}\nUser-agent: Knowledge-Graph\nDisallow:`, '/private'),
    ).toBe(true);
  });

  it('también se respeta con una lista de URL', async () => {
    const server = await serve((request, response) =>
      response.end(
        request.url === '/robots.txt' ? 'User-agent: *\nDisallow: /no' : 'x',
      ),
    );
    const provider = createWebSourceProvider({
      allowPrivateAddresses: true,
      discovery: {
        mode: 'urls',
        urls: [`${server.origin}/no`, `${server.origin}/yes`],
      },
      limits: { maxPages: 5, maxDepth: 0 },
    });
    const entries = await listAll(provider);
    expect(entries.map((entry) => entry.uri)).toEqual([`${server.origin}/yes`]);
  });
});

describe('documentos web', () => {
  it('usa el tipo del servidor y conserva binarios y juegos de caracteres', async () => {
    const pdf = Buffer.from([0x25, 0x50, 0x44, 0x46, 0xff, 0x80, 0x00]);
    const server = await serve((request, response) => {
      if (request.url === '/doc') {
        response.writeHead(200, { 'Content-Type': 'application/pdf' });
        response.end(pdf);
      } else {
        response.writeHead(200, {
          'Content-Type': 'text/html; charset=iso-8859-1',
        });
        response.end(Buffer.from('año', 'latin1'));
      }
    });
    const provider = createWebSourceProvider({
      allowPrivateAddresses: true,
      respectRobots: false,
      discovery: {
        mode: 'urls',
        urls: [`${server.origin}/doc`, `${server.origin}/page`],
      },
      limits: { maxPages: 5, maxDepth: 0 },
    });
    const [doc, page] = await readAllFrom(provider);
    expect(doc!.mimeType).toBe('application/pdf');
    expect(Buffer.from(doc!.content, 'latin1').equals(pdf)).toBe(true);
    expect(page!.mimeType).toBe('text/html');
    expect(page!.content).toBe('año');
  });

  it('el rastreo no hace más peticiones que maxPages aunque fallen', async () => {
    const server = await serve((request, response) => {
      response.writeHead(request.url === '/' ? 200 : 404, {
        'Content-Type': 'text/html',
      });
      response.end('<a href=/1></a><a href="/2"></a><a href="/3#x"></a>');
    });
    const provider = createWebSourceProvider({
      allowPrivateAddresses: true,
      respectRobots: false,
      discovery: { mode: 'crawl', seedUrl: server.origin },
      limits: { maxPages: 3, maxDepth: 5 },
    });
    expect(await listAll(provider)).toHaveLength(1);
    expect(server.requests).toHaveLength(3);
  });
});

describe('API HTTP', () => {
  it('cada listado refleja los cambios y usa peticiones condicionales', async () => {
    let version = 1;
    const server = await serve((request, response) => {
      const etag = `"v${String(version)}"`;
      const fresh = request.headers['if-none-match'] === etag;
      response.writeHead(fresh ? 304 : 200, { ETag: etag });
      response.end(fresh ? '' : JSON.stringify([{ id: 'a', v: version }]));
    });
    const provider = createHttpApiSourceProvider({
      allowPrivateAddresses: true,
      url: `${server.origin}/items`,
      transformResponse: (payload) =>
        (payload as { id: string; v: number }[]).map((item) => ({
          id: item.id,
          content: String(item.v),
        })),
    });
    const readAll = async () =>
      (await readAllFrom(provider)).map((document) => document.content);
    expect(await readAll()).toEqual(['1']);
    expect(await readAll()).toEqual(['1']);
    version = 2;
    expect(await readAll()).toEqual(['2']);
    expect(server.requests).toHaveLength(3);
  });

  it('interpreta cabeceras Link con comas y varias relaciones', () => {
    const next = (link: string) => parseLinkHeaderNext(new Headers({ link }));
    expect(next('<https://x/?a=1,2>; rel="prev", </b>; rel="last next"')).toBe(
      '/b',
    );
    expect(next('</c>; title="rel=next"; rel=prev')).toBeUndefined();
  });
});
