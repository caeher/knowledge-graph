import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { BUILTIN_PROVIDER_KINDS } from '@knowledge-graph/contracts';
import { listContractRules } from '@knowledge-graph/testing';
import { expect, it } from 'vitest';

import { listPackages } from '../src/workspace-packages.js';

const packages = listPackages();

it.each(BUILTIN_PROVIDER_KINDS)('el kit comprueba la categoría %s', (kind) => {
  expect(listContractRules(kind).length).toBeGreaterThan(0);
});

const implementations = packages.filter(
  ({ directory, name }) =>
    /[\\/]packages[\\/](providers|storage|layouts)[\\/]/.test(directory) &&
    // Base común de los layouts de fuerzas: no es un provider.
    name !== '@knowledge-graph/layout-force-core',
);

it.each(implementations)('$name ejecuta las reglas del contrato', (item) => {
  const tests = globSync('tests/**/*.ts', { cwd: item.directory }).map((file) =>
    readFileSync(path.join(item.directory, file), 'utf8'),
  );
  expect(tests.some((text) => text.includes("'@knowledge-graph/testing"))).toBe(
    true,
  );
});

it.each(packages)('$name tiene pruebas', ({ directory }) => {
  expect(globSync('tests/**/*.test.*', { cwd: directory })).not.toEqual([]);
});
