import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { testProvider } from '@caeher/knowledge-graph-testing/vitest';
import { afterAll, beforeAll } from 'vitest';

import { createFilesystemSourceProvider } from '../src/index.js';

let rootDirectory = '';

beforeAll(async () => {
  rootDirectory = await mkdtemp(join(tmpdir(), 'kg-source-'));
  await writeFile(join(rootDirectory, 'a.md'), '# Uno');
  await writeFile(join(rootDirectory, 'b.md'), '# Dos');
});
afterAll(async () => {
  await rm(rootDirectory, { recursive: true, force: true });
});

testProvider('source', () =>
  createFilesystemSourceProvider({ rootDirectory, include: ['**/*.md'] }),
);
