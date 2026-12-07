import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const repository = fileURLToPath(new URL('..', import.meta.url));
const turbo = path.join(repository, 'node_modules/turbo/bin/turbo');
const tsc = path.join(repository, 'node_modules/typescript/bin/tsc');

it('builds ESM declarations with the shared strict TypeScript options', () => {
  const parent = path.join(repository, '.tooling-fixtures');
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(path.join(parent, 'typescript-'));
  try {
    writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
    writeFileSync(
      path.join(root, 'tsconfig.json'),
      JSON.stringify({
        extends: '../../tsconfig.base.json',
        compilerOptions: { rootDir: 'src', outDir: 'dist' },
        include: ['src'],
      }),
    );
    mkdirSync(path.join(root, 'src'));
    writeFileSync(
      path.join(root, 'src/index.ts'),
      'export const first = (values: string[]) => values[0];',
    );
    execFileSync(process.execPath, [tsc, '-p', root], { encoding: 'utf8' });
    expect(readFileSync(path.join(root, 'dist/index.js'), 'utf8')).toContain(
      'export const first',
    );
    expect(readFileSync(path.join(root, 'dist/index.d.ts'), 'utf8')).toContain(
      'string | undefined',
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('runs dependencies first and only invalidates changed packages and dependents', () => {
  const parent = path.join(repository, '.tooling-fixtures');
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(path.join(parent, 'turbo-'));
  const pnpm = process.env.npm_execpath;
  if (!pnpm) throw new Error('Run this test through pnpm test.');
  const tasks = ['build', 'typecheck', 'lint', 'test'];
  const writeJSON = (name: string, data: unknown) =>
    writeFileSync(path.join(root, name), JSON.stringify(data));
  try {
    // Give Turbo its own Git boundary: the parent ignores temporary fixtures.
    execFileSync('git', ['init', '--quiet'], { cwd: root, stdio: 'pipe' });
    writeFileSync(
      path.join(root, '.gitignore'),
      'node_modules/\ndist/\n.turbo/\nexecutions.log\n',
    );
    writeJSON('package.json', {
      name: 'tooling-verification',
      private: true,
      packageManager: 'pnpm@10.24.0',
    });
    // Exercise every workspace glob, including the nested categories.
    writeFileSync(
      path.join(root, 'pnpm-workspace.yaml'),
      readFileSync(path.join(repository, 'pnpm-workspace.yaml')),
    );
    writeFileSync(
      path.join(root, 'turbo.json'),
      readFileSync(path.join(repository, 'turbo.json')),
    );
    writeFileSync(
      path.join(root, 'task.cjs'),
      `const fs = require('node:fs');
const path = require('node:path');
const name = require(path.join(process.cwd(), 'package.json')).name;
const task = process.argv[2];
fs.appendFileSync(${JSON.stringify(path.join(root, 'executions.log'))}, name + ':' + task + '\\n');
if (task === 'build') {
  fs.mkdirSync('dist', { recursive: true });
  fs.writeFileSync('dist/index.js', 'export {};');
}
`,
    );
    const packages = {
      contracts: 'packages/contracts',
      core: 'packages/core',
      app: 'apps/demo',
      independent: 'examples/independent',
      provider: 'packages/providers/sample',
      storage: 'packages/storage/sample',
      layout: 'packages/layouts/sample',
      adapter: 'packages/adapters/sample',
      integration: 'packages/integrations/sample',
    };
    for (const [name, directory] of Object.entries(packages)) {
      mkdirSync(path.join(root, directory), { recursive: true });
      const worker = path
        .relative(path.join(root, directory), path.join(root, 'task.cjs'))
        .replaceAll('\\', '/');
      writeJSON(`${directory}/package.json`, {
        name,
        version: '0.0.0',
        private: true,
        scripts: Object.fromEntries(
          tasks.map((task) => [task, `node ${worker} ${task}`]),
        ),
        dependencies:
          name === 'core'
            ? { contracts: 'workspace:*' }
            : name === 'app'
              ? { core: 'workspace:*' }
              : {},
      });
      writeFileSync(path.join(root, directory, 'source.txt'), name);
    }
    const pnpmIsScript = /\.[cm]?js$/i.test(pnpm);
    execFileSync(
      pnpmIsScript ? process.execPath : pnpm,
      [
        ...(pnpmIsScript ? [pnpm] : []),
        'install',
        '--offline',
        '--ignore-scripts',
        '--no-frozen-lockfile',
      ],
      { cwd: root, encoding: 'utf8', stdio: 'pipe' },
    );
    execFileSync('git', ['add', '-A'], { cwd: root, stdio: 'pipe' });
    const run = () =>
      execFileSync(process.execPath, [turbo, 'run', ...tasks], {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, TURBO_TELEMETRY_DISABLED: '1' },
        stdio: 'pipe',
      });
    const log = () =>
      readFileSync(path.join(root, 'executions.log'), 'utf8')
        .trim()
        .split(/\r?\n/);
    run();
    const first = log();
    expect(first).toHaveLength(Object.keys(packages).length * tasks.length);
    for (const task of tasks) {
      expect(first.indexOf(`contracts:${task}`)).toBeLessThan(
        first.indexOf(`core:${task}`),
      );
      expect(first.indexOf(`core:${task}`)).toBeLessThan(
        first.indexOf(`app:${task}`),
      );
    }
    run();
    expect(log()).toEqual(first);
    writeFileSync(path.join(root, 'packages/core/source.txt'), 'changed');
    run();
    expect(log().slice(first.length).sort()).toEqual(
      ['core', 'app']
        .flatMap((name) => tasks.map((task) => `${name}:${task}`))
        .sort(),
    );
    // A cache hit must restore build artifacts, not merely skip execution.
    rmSync(path.join(root, 'packages/core/dist'), { recursive: true });
    run();
    expect(log()).toHaveLength(first.length + tasks.length * 2);
    expect(
      readFileSync(path.join(root, 'packages/core/dist/index.js'), 'utf8'),
    ).toBe('export {};');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
