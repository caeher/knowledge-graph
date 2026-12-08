import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';

const root = mkdtempSync(path.join(os.tmpdir(), 'kg-boundaries-'));
writeFileSync(path.join(root, 'pnpm-workspace.yaml'), 'packages: []');
for (const group of ['providers', 'storage', 'adapters']) {
  const directory = path.join(root, 'packages', group, 'implementation');
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    path.join(directory, 'package.json'),
    JSON.stringify({ name: `@custom/implementation-${group}` }),
  );
}
const eslint = new ESLint({
  cwd: root,
  overrideConfigFile: fileURLToPath(
    new URL('../eslint.config.mjs', import.meta.url),
  ),
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

async function violations(code: string, owner = 'core', folder = 'src') {
  const results = await eslint.lintText(code, {
    filePath: path.join(root, 'packages', owner, folder, 'index.ts'),
  });
  return results.flatMap((result) =>
    result.messages.filter(
      (message) => message.ruleId === 'architecture/core-boundaries',
    ),
  );
}

describe('core and contracts import boundaries', () => {
  it.each([
    'core',
    'contracts',
    'graph-model',
    'event-system',
    'pipeline',
    'query-engine',
    'memory-engine',
    'interaction-controller',
  ])('rejects every import form from %s', async (owner) => {
    for (const code of [
      "import '@kg/provider-openai';",
      "export * from '@kg/storage-memory';",
      "export { x } from '@kg/adapter-ui';",
      "void import('@kg/providers/openai');",
      "require('@kg/adapters/ui');",
      "import type { X } from '@kg/provider-openai';",
      "import X = require('@kg/provider-openai');",
      "type X = import('@kg/provider-openai').X;",
      "import '../../providers/openai/src/index.js';",
      "import '@custom/implementation-storage/internal';",
      "import '@custom/implementation-providers';",
      "import '@custom/implementation-adapters';",
    ]) {
      expect(await violations(code, owner), code).toHaveLength(1);
    }
  });

  it('enforces the dependency graph between core packages', async () => {
    for (const [owner, target, count] of [
      ['contracts', 'graph-model', 0],
      ['core', 'pipeline', 0],
      ['core', 'core', 0],
      ['graph-model', 'contracts', 1],
      ['contracts', 'core', 1],
      ['query-engine', 'pipeline', 1],
      ['pipeline', 'core', 1],
      ['interaction-controller', 'core', 1],
    ] as const) {
      for (const source of [
        `@caeher/knowledge-graph-${target}`,
        `../../${target}/src/index.js`,
      ]) {
        expect(
          await violations(`import '${source}';`, owner),
          `${owner} -> ${source}`,
        ).toHaveLength(count);
      }
    }
  });

  it('lets tests use real implementations', async () => {
    expect(
      await violations("import '@kg/storage-memory';", 'core', 'tests'),
    ).toHaveLength(0);
  });

  it('allows contracts, helpers and consumers of providers', async () => {
    expect(await violations("import '@kg/contracts';")).toHaveLength(0);
    expect(await violations("import './provider-options.js';")).toHaveLength(0);
    expect(
      await violations("import '@kg/provider-openai';", 'ui'),
    ).toHaveLength(0);
  });

  it('rejects forbidden subpaths regardless of their generated suffix', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom('provider', 'storage', 'adapter'),
        fc.stringMatching(/^[a-z][a-z0-9]{0,15}$/),
        async (kind, suffix) => {
          expect(
            await violations(`import '@kg/${kind}-${suffix}/internal';`),
          ).toHaveLength(1);
        },
      ),
      { numRuns: 30 },
    );
  });
});

describe('applications use the public API', () => {
  const directory = path.join(root, 'packages', 'published');
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    path.join(directory, 'package.json'),
    JSON.stringify({
      name: '@caeher/knowledge-graph-published',
      exports: { '.': './dist/index.js', './testing': './dist/testing.js' },
    }),
  );
  const internal = async (code: string, folder: string) =>
    (
      await eslint.lintText(code, {
        filePath: path.join(root, folder, 'demo', 'index.ts'),
      })
    ).flatMap((result) =>
      result.messages.filter(
        (message) => message.ruleId === 'architecture/public-api',
      ),
    );

  it.each(['apps', 'examples'])(
    'rejects internal paths in %s',
    async (folder) => {
      for (const source of [
        '@caeher/knowledge-graph-published/dist/index.js',
        '@caeher/knowledge-graph-published/src/secret.js',
        '@caeher/knowledge-graph-missing',
        '../../packages/published/src/index.js',
      ]) {
        expect(await internal(`import '${source}';`, folder)).toHaveLength(1);
        expect(
          await internal(`void import('${source}');`, folder),
        ).toHaveLength(1);
      }
      for (const source of [
        '@caeher/knowledge-graph-published',
        '@caeher/knowledge-graph-published/testing',
        './local.js',
        'react',
      ]) {
        expect(await internal(`import '${source}';`, folder)).toEqual([]);
      }
    },
  );
});
