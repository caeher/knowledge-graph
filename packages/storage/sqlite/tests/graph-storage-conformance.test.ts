import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineGraphStorageConformanceSuite } from '@knowledge-graph/testing';

import { createSqliteGraphStorage } from '../src/index.js';
import { disposeSqliteStorage } from './helpers.js';

defineGraphStorageConformanceSuite({
  suiteName: 'sqlite graph storage (memory)',
  factory: {
    create: () => createSqliteGraphStorage(),
    dispose: async (provider) => {
      await disposeSqliteStorage(provider);
    },
  },
});

defineGraphStorageConformanceSuite({
  suiteName: 'sqlite graph storage (file)',
  factory: {
    create: () => {
      const directory = mkdtempSync(join(tmpdir(), 'kg-sqlite-'));
      return createSqliteGraphStorage({
        path: join(directory, 'graph.db'),
      });
    },
    dispose: async (provider) => {
      await disposeSqliteStorage(provider);
    },
  },
});
