import {
  createSecretRef,
  serializeForLog,
} from '@caeher/knowledge-graph-contracts';
import type { ProcessingContext } from '@caeher/knowledge-graph-contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { createGithubSourceProvider } from '../src/create-github-source-provider.js';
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

describe('createGithubSourceProvider', () => {
  it('lists repository files and optional issues', async () => {
    const server = await startTestHttpServer((request, response) => {
      const url = request.url ?? '/';
      if (url.startsWith('/repos/acme/demo/git/trees/main')) {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({
            tree: [
              { path: 'README.md', type: 'blob', sha: 'abc' },
              { path: 'src/index.ts', type: 'blob', sha: 'def' },
            ],
          }),
        );
        return;
      }
      if (url.startsWith('/repos/acme/demo/contents/README.md')) {
        response.writeHead(200, {
          'Content-Type': 'application/json',
          ETag: '"r1"',
        });
        response.end(
          JSON.stringify({
            content: Buffer.from('# Readme', 'utf8').toString('base64'),
            encoding: 'base64',
          }),
        );
        return;
      }
      if (url.startsWith('/repos/acme/demo/issues')) {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify([
            {
              number: 1,
              title: 'Bug',
              body: 'Details',
              updated_at: '2025-01-01T00:00:00Z',
            },
          ]),
        );
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(server);

    const token = createSecretRef(
      'github-test',
      () => 'ghp_super_secret_value',
    );
    const provider = createGithubSourceProvider({
      owner: 'acme',
      repo: 'demo',
      ref: 'main',
      paths: ['README.md'],
      includeIssues: true,
      allowPrivateAddresses: true,
      apiBaseUrl: `${server.origin}/`,
      token,
    });

    const entries: string[] = [];
    for await (const entry of provider.list(testContext)) {
      entries.push(entry.relativePath ?? '');
      if (entry.relativePath === 'README.md') {
        const payload = await provider.read(entry, testContext);
        expect(payload.content).toContain('# Readme');
      }
    }

    expect(entries).toEqual(expect.arrayContaining(['README.md', 'issues/1']));
    expect(
      server.requests.some(
        (record) =>
          record.headers.authorization === 'Bearer ghp_super_secret_value',
      ),
    ).toBe(true);

    const serialized = serializeForLog({ token, message: 'failure' });
    expect(serialized).not.toContain('ghp_super_secret_value');
  });
});
