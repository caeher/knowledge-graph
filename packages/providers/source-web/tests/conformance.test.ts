import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import {
  createHttpApiSourceProvider,
  createWebSourceProvider,
} from '../src/index.js';

const URLS = ['https://example.com/a', 'https://example.com/b'];

testProvider(
  'source',
  () =>
    createWebSourceProvider({
      discovery: { mode: 'urls', urls: URLS },
      limits: { maxPages: 5, maxDepth: 0 },
      respectRobots: false,
      fetch: async (input) =>
        new Response(`<p>${String(input)}</p>`, {
          headers: { 'Content-Type': 'text/html' },
        }),
    }),
  { name: 'web' },
);
testProvider(
  'source',
  () =>
    createHttpApiSourceProvider({
      url: 'https://example.com/api',
      fetch: async () => Response.json(URLS),
      transformResponse: (payload) =>
        (payload as string[]).map((uri) => ({
          content: `Documento ${uri}`,
          title: uri,
          mimeType: 'text/plain',
        })),
    }),
  { name: 'API HTTP' },
);
