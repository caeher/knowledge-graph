import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { describe, expect, it } from 'vitest';

import {
  CURRENT_POSTGRES_SCHEMA_VERSION,
  createPostgresGraphStorage,
  migratePostgresSchema,
  readPostgresSchemaVersion,
} from '../src/index.js';
import {
  createTestPool,
  disposePostgresStorage,
  loadPostgresTestConfig,
  postgresUrl,
  uniqueSchema,
} from './helpers.js';

const config = loadPostgresTestConfig();

describe.skipIf(config.skip)('migraciones versionadas', () => {
  it('actualiza un esquema anterior y conserva los datos', async () => {
    const schema = uniqueSchema('kgold');
    const workspace = `ws-migrate-${crypto.randomUUID()}`;
    const ctx = createTestProcessingContext(workspace);
    const pool = createTestPool(postgresUrl());
    try {
      await migratePostgresSchema(pool, schema, 1);
      expect(await readPostgresSchemaVersion(pool, schema)).toBe(1);
      await pool.query(
        `INSERT INTO "${schema}".nodes (
          workspace, id, type, label, aliases, content, weight,
          properties, metadata, provenance, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11, $12)`,
        [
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
        ],
      );
    } finally {
      await pool.end();
    }

    const upgraded = createPostgresGraphStorage({
      poolConfig: { connectionString: postgresUrl(), max: 4 },
      schema,
    });
    const [node] = await upgraded.getNodes(['n-old'], ctx);
    expect(node?.id).toBe('n-old');
    expect(node?.label).toBe('Doc');
    const search = await upgraded.searchText(
      { query: 'murciélago', limit: 10 },
      ctx,
    );
    expect(search.items.some((item) => item.id === 'n-old')).toBe(true);
    await disposePostgresStorage(upgraded);

    const verify = createTestPool(postgresUrl());
    try {
      expect(await readPostgresSchemaVersion(verify, schema)).toBe(
        CURRENT_POSTGRES_SCHEMA_VERSION,
      );
    } finally {
      await verify.end();
    }
  });
});
