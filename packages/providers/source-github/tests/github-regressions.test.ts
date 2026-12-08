import {
  createSecretRef,
  type SourceDocumentPayload,
} from '@caeher/knowledge-graph-contracts';
import { expect, it } from 'vitest';

import { createGithubSourceProvider } from '../src/index.js';

const noop = () => undefined;
const ctx = {
  signal: new AbortController().signal,
  workspace: { root: 'w' },
  executionId: 'e',
  logger: { debug: noop, info: noop, warn: noop, error: noop },
};

type Handler = (url: URL, init: RequestInit) => unknown;

function setup(handler: Handler, options = {}) {
  return createGithubSourceProvider({
    owner: 'acme',
    repo: 'demo',
    ref: 'feature/x',
    token: createSecretRef('gh', () => 'ghp_secret'),
    ...options,
    fetch: async (input, init) => {
      const result = handler(new URL(String(input)), init ?? {});
      return result instanceof Response ? result : Response.json(result);
    },
  });
}

async function readAll(provider: ReturnType<typeof setup>) {
  const documents: SourceDocumentPayload[] = [];
  for await (const entry of provider.list(ctx)) {
    documents.push(await provider.read(entry, ctx));
  }
  return documents;
}

it('pagina issues, omite pull requests y pagina discusiones por número', async () => {
  const issue = (number: number, extra = {}) => ({
    number,
    title: `I${String(number)}`,
    body: null,
    updated_at: '2025-01-01T00:00:00Z',
    ...extra,
  });
  const provider = setup(
    (url, init) => {
      if (url.pathname.includes('/git/trees/')) {
        return { tree: [] };
      }
      if (url.pathname === '/graphql') {
        const { variables } = JSON.parse(init.body as string) as {
          variables: { after: string | null };
        };
        const second = variables.after === 'c1';
        return {
          data: {
            repository: {
              discussions: {
                nodes: [
                  {
                    number: second ? 40 : 70,
                    title: 'D',
                    body: 'b',
                    updatedAt: '2025-01-01T00:00:00Z',
                  },
                ],
                pageInfo: { hasNextPage: !second, endCursor: 'c1' },
              },
            },
          },
        };
      }
      return url.searchParams.get('page') === '2'
        ? [issue(3)]
        : Response.json([issue(1), issue(2, { pull_request: {} })], {
            headers: { link: `<${url.toString()}&page=2>; rel="next"` },
          });
    },
    { includeIssues: true, includeDiscussions: true },
  );
  expect((await readAll(provider)).map((item) => item.origin.uri)).toEqual([
    'https://github.com/acme/demo/issues/1',
    'https://github.com/acme/demo/issues/3',
    'https://github.com/acme/demo/discussions/70',
    'https://github.com/acme/demo/discussions/40',
  ]);
});

it('recorre árboles recortados, codifica rutas y lee archivos grandes', async () => {
  const bytes = Buffer.from([0x25, 0x50, 0xff, 0x00]);
  const provider = setup((url) => {
    const path = url.pathname;
    if (path.endsWith('/git/trees/feature%2Fx')) {
      return url.searchParams.has('recursive')
        ? { tree: [], truncated: true }
        : { tree: [{ path: 'a#b', type: 'tree', sha: 't1' }] };
    }
    if (path.endsWith('/git/trees/t1')) {
      return { tree: [{ path: 'c d.pdf', type: 'blob', sha: 'b1' }] };
    }
    if (path.endsWith('/contents/a%23b/c%20d.pdf')) {
      return { encoding: 'none', content: '', sha: 'b1' };
    }
    if (path.endsWith('/git/blobs/b1')) {
      return { encoding: 'base64', content: bytes.toString('base64') };
    }
    return new Response('', { status: 404 });
  });
  const [file] = await readAll(provider);
  expect(file!.origin.relativePath).toBe('a#b/c d.pdf');
  expect(file!.origin.uri).toBe(
    'https://github.com/acme/demo/blob/feature/x/a%23b/c%20d.pdf',
  );
  expect(file!.encoding).toBe('binary');
  expect(Buffer.from(file!.content, 'latin1').equals(bytes)).toBe(true);
});

it('informa los errores sin exponer el token', async () => {
  const failing = setup(() => new Response('', { status: 401 }));
  const error = await readAll(failing).catch((reason: unknown) => reason);
  expect(error).toMatchObject({ code: 'configuration' });
  expect(JSON.stringify(error) + String(error)).not.toContain('ghp_secret');

  const limited = setup(
    () =>
      new Response('', {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0', 'retry-after': '7' },
      }),
  );
  await expect(readAll(limited)).rejects.toMatchObject({
    retryable: true,
    context: { retryAfterMs: 7_000 },
  });

  const graphql = setup(
    (url) =>
      url.pathname === '/graphql'
        ? { data: null, errors: [{ message: 'nope' }] }
        : { tree: [] },
    { includeDiscussions: true },
  );
  await expect(readAll(graphql)).rejects.toThrow(/nope/);
});
