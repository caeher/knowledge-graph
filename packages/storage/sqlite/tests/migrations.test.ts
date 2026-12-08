import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { describe, expect, it } from 'vitest';

import {
  CURRENT_SQLITE_SCHEMA_VERSION,
  createSqliteGraphStorage,
  migrateSqliteSchema,
  readSqliteSchemaVersion,
} from '../src/index.js';
import { disposeSqliteStorage } from './helpers.js';
import { openSqliteDatabase } from '../src/sqlite-database.js';

describe('migraciones versionadas', () => {
  it('actualiza un esquema anterior y conserva los datos', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'kg-sqlite-migrate-'));
    const path = join(directory, 'graph.db');
    const workspace = `ws-migrate-${crypto.randomUUID()}`;
    const ctx = createTestProcessingContext(workspace);

    const legacy = openSqliteDatabase({
      path,
      busyTimeoutMs: 5_000,
      wal: true,
    });
    migrateSqliteSchema(legacy, 1);
    expect(readSqliteSchemaVersion(legacy)).toBe(1);
    legacy
      .prepare(
        `INSERT INTO nodes (
          workspace, id, type, label, aliases, content, weight,
          properties, metadata, provenance, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        workspace,
        'n-old',
        'document',
        'Doc',
        '[]',
        'el veloz murciélago hindú',
        1,
        '{}',
        '{}',
        '[]',
        '2026-01-01T00:00:00.000Z',
        '2026-01-01T00:00:00.000Z',
      );
    legacy.close();

    const upgraded = createSqliteGraphStorage({ path });
    const [node] = await upgraded.getNodes(['n-old'], ctx);
    expect(node?.id).toBe('n-old');
    expect(node?.label).toBe('Doc');
    const search = await upgraded.searchText(
      { query: 'murciélago', limit: 10 },
      ctx,
    );
    expect(search.items.some((item) => item.id === 'n-old')).toBe(true);
    await disposeSqliteStorage(upgraded);

    const verify = new DatabaseSync(path);
    migrateSqliteSchema(verify);
    expect(readSqliteSchemaVersion(verify)).toBe(CURRENT_SQLITE_SCHEMA_VERSION);
    verify.close();
  });
});
