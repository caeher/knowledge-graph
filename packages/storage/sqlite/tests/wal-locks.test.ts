import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  createSqliteGraphStorage,
  inspectSqliteGraphStorage,
} from '../src/index.js';
import { disposeSqliteStorage } from './helpers.js';

describe('WAL y bloqueos', () => {
  it('abre archivos en WAL con busy_timeout configurado', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'kg-sqlite-wal-'));
    const storage = createSqliteGraphStorage({
      path: join(directory, 'graph.db'),
      busyTimeoutMs: 1_500,
    });
    const diagnostics = inspectSqliteGraphStorage(storage);
    expect(diagnostics.journalMode).toBe('wal');
    expect(diagnostics.busyTimeout).toBe(1_500);
    expect(diagnostics.walEnabled).toBe(true);
    await disposeSqliteStorage(storage);
  });
});
