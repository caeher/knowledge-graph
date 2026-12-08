import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createGithubSourceProvider } from '../src/index.js';

testProvider('source', () =>
  createGithubSourceProvider({
    owner: 'acme',
    repo: 'demo',
    ref: 'main',
    fetch: async (input) =>
      String(input).includes('/git/trees/')
        ? Response.json({
            tree: ['README.md', 'docs/guide.md'].map((path) => ({
              path,
              type: 'blob',
              sha: path,
            })),
          })
        : Response.json({
            content: Buffer.from('# Demo').toString('base64'),
            encoding: 'base64',
          }),
  }),
);
