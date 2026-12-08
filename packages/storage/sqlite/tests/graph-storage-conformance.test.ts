import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createSqliteGraphStorage } from '../src/index.js';

testProvider('graph-storage', () => createSqliteGraphStorage(), {
  name: 'sqlite graph storage (memory)',
});

testProvider(
  'graph-storage',
  () => {
    const directory = mkdtempSync(join(tmpdir(), 'kg-sqlite-'));
    return createSqliteGraphStorage({
      path: join(directory, 'graph.db'),
    });
  },
  { name: 'sqlite graph storage (file)' },
);
