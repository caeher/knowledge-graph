import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import process from 'node:process';
import { URL } from 'node:url';

test('versionado conjunto, simulación y rechazo sin escrituras parciales', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'kg-release-'));
  const core = path.join(root, 'packages/core');
  const provider = path.join(root, 'packages/providers/sample');
  const helper = path.join(root, 'packages/integrations/scenarios');
  const manifest = (directory) => path.join(directory, 'package.json');
  const version = path.join(core, 'src/version.ts');
  const read = (file) => readFileSync(file, 'utf8');
  try {
    for (const directory of [
      core + '/src',
      provider,
      helper,
      root + '/tooling',
    ]) {
      mkdirSync(directory, { recursive: true });
    }
    copyFileSync(
      new URL('./release.mjs', import.meta.url),
      root + '/tooling/release.mjs',
    );
    for (const directory of [core, provider, helper]) {
      writeFileSync(
        manifest(directory),
        JSON.stringify({
          name:
            directory === core
              ? '@caeher/knowledge-graph'
              : directory === provider
                ? '@caeher/knowledge-graph-sample'
                : '@caeher/knowledge-graph-integration-scenarios',
          version: '0.0.0',
          private: directory === helper,
          dependencies: { '@caeher/knowledge-graph': 'workspace:*' },
        }),
      );
    }
    writeFileSync(version, "export const KNOWLEDGE_GRAPH_VERSION = '0.0.0';\n");
    const run = (...args) =>
      spawnSync(process.execPath, [root + '/tooling/release.mjs', ...args], {
        encoding: 'utf8',
      });
    assert.equal(run('minor', '--dry-run').status, 0);
    assert.equal(JSON.parse(read(manifest(core))).version, '0.0.0');
    assert.equal(run('minor').status, 0);
    assert.equal(JSON.parse(read(manifest(core))).version, '0.1.0');
    assert.equal(JSON.parse(read(manifest(provider))).version, '0.1.0');
    assert.equal(JSON.parse(read(manifest(helper))).version, '0.0.0');
    assert.equal(
      JSON.parse(read(manifest(provider))).dependencies[
        '@caeher/knowledge-graph'
      ],
      'workspace:*',
    );
    assert.match(read(version), /'0\.1\.0'/);
    assert.equal(run('1.2.3').status, 0);
    const before = read(manifest(core));
    assert.notEqual(run('1.0.0').status, 0);
    assert.equal(read(manifest(core)), before);
    writeFileSync(manifest(provider), '<<<<<<< HEAD');
    assert.notEqual(run('patch').status, 0);
    assert.equal(read(manifest(core)), before);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
