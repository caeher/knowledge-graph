import { execFile } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  assertBuilt,
  internalClosure,
  listPackages,
} from '../src/workspace-packages.js';

const run = promisify(execFile);
const packages = listPackages();
const root = mkdtempSync(path.join(tmpdir(), 'kg-tarballs-'));
const tarballs = new Map<string, string>();

/** Dependen de un navegador o de un compilador: se instalan, pero Node no los importa. */
const NEEDS_BUNDLER = new Set([
  '@caeher/knowledge-graph-adapter-sigma',
  '@caeher/knowledge-graph-adapter-force-graph',
  '@caeher/knowledge-graph-integration-angular',
]);

// Entradas opcionales: requieren un ejecutor activo o fast-check del consumidor.
const NEEDS_TEST_HOST = new Set([
  '@caeher/knowledge-graph-adapter-core/testing',
  '@caeher/knowledge-graph-testing/arbitraries',
]);

async function pnpm(args: readonly string[], cwd: string): Promise<string> {
  const cli = process.env['npm_execpath'];
  if (cli === undefined) {
    throw new Error('Run this test through pnpm.');
  }
  const [command, prefix] = /\.[cm]?js$/.test(cli)
    ? [process.execPath, [cli]]
    : [cli, []];
  try {
    const { stdout } = await run(command, [...prefix, ...args], {
      cwd,
      maxBuffer: 64 * 1024 * 1024,
    });
    return stdout;
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: string; stderr?: string };
    throw new Error(
      `pnpm ${args.join(' ')} failed:\n${stdout ?? ''}${stderr ?? ''}`,
      { cause: error },
    );
  }
}

beforeAll(async () => {
  assertBuilt(packages);
  await Promise.all(
    packages.map(async ({ name, version, directory }) => {
      await pnpm(['pack', '--pack-destination', root], directory);
      const file = path.join(
        root,
        `${name.slice(1).replace('/', '-')}-${version}.tgz`,
      );
      expect(existsSync(file), file).toBe(true);
      tarballs.set(name, `file:${file.replaceAll('\\', '/')}`);
    }),
  );
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
});

describe.concurrent('instalación por separado', { concurrent: true }, () => {
  it.each(packages)('$name', async ({ name, entries }) => {
    const project = path.join(root, name.slice('@caeher/'.length));
    mkdirSync(project);
    writeFileSync(
      path.join(project, 'package.json'),
      JSON.stringify({
        name: 'consumer',
        private: true,
        type: 'module',
        dependencies: { [name]: tarballs.get(name) },
        // Los paquetes aún no están publicados: sus dependencias son otros tarballs.
        pnpm: { overrides: Object.fromEntries(tarballs) },
      }),
    );
    // Sin esto, pnpm buscaría un workspace en las carpetas superiores.
    writeFileSync(path.join(project, 'pnpm-workspace.yaml'), 'packages: []\n');
    await pnpm(['install', '--prefer-offline', '--ignore-scripts'], project);

    const store = path.join(project, 'node_modules/.pnpm');
    const installedNames = new Set<string>();
    // Los nombres de carpetas de tarballs varían según pnpm y la longitud de ruta.
    // Comprobar identidades reales mantiene la prueba portable entre Windows y Linux.
    for (const entry of readdirSync(store)) {
      const scope = path.join(store, entry, 'node_modules/@caeher');
      if (!existsSync(scope)) continue;
      for (const dependency of readdirSync(scope)) {
        const manifest = JSON.parse(
          readFileSync(path.join(scope, dependency, 'package.json'), 'utf8'),
        ) as { name: string };
        installedNames.add(manifest.name);
      }
    }
    const installed = packages
      .map((item) => item.name)
      .filter((item) => installedNames.has(item));
    expect(installed).toEqual(internalClosure(packages, name));

    if (NEEDS_BUNDLER.has(name)) {
      return;
    }
    const specifiers = entries
      .filter(({ path: entry }) => entry !== './worker' && entry !== './vitest')
      .map(({ path: entry }) => path.posix.join(name, entry))
      .filter((entry) => !NEEDS_TEST_HOST.has(entry));
    const script = `for (const item of ${JSON.stringify(specifiers)}) {
      const loaded = await import(item);
      if (Object.keys(loaded).length === 0) throw new Error(item + ' exports nothing');
    }`;
    await run(process.execPath, ['--input-type=module', '--eval', script], {
      cwd: project,
    });
  });
});
