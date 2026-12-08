import { describe, expect, it } from 'vitest';

import {
  CURRENT_POSTGRES_SCHEMA_VERSION,
  migratePostgresSchema,
  readPostgresSchemaVersion,
} from '../src/index.js';
import {
  createTestPool,
  loadPostgresTestConfig,
  postgresUrl,
  uniqueSchema,
} from './helpers.js';

const config = loadPostgresTestConfig();

describe.skipIf(config.skip)('migraciones concurrentes', () => {
  it('varios procesos migran el mismo esquema sin corromperlo', async () => {
    const schema = uniqueSchema('kgmig');
    const pools = Array.from({ length: 6 }, () =>
      createTestPool(postgresUrl()),
    );
    const first = pools[0];
    if (first === undefined) {
      throw new Error('expected at least one pool');
    }
    try {
      await Promise.all(
        pools.map((pool) => migratePostgresSchema(pool, schema)),
      );
      const version = await readPostgresSchemaVersion(first, schema);
      expect(version).toBe(CURRENT_POSTGRES_SCHEMA_VERSION);
      const tables = await first.query<{ relname: string }>(
        `SELECT c.relname
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = $1 AND c.relkind = 'r'
         ORDER BY c.relname`,
        [schema],
      );
      expect(tables.rows.map((row) => row.relname)).toEqual(
        expect.arrayContaining([
          'nodes',
          'edges',
          'communities',
          'documents',
          'graph_metadata',
          'schema_migrations',
        ]),
      );
      const versions = await first.query<{ version: number }>(
        `SELECT version FROM ${quoteBare(schema)}.schema_migrations ORDER BY version`,
      );
      expect(versions.rows.map((row) => Number(row.version))).toEqual([1, 2]);
    } finally {
      await Promise.all(pools.map((pool) => pool.end()));
    }
  });
});

function quoteBare(schema: string): string {
  return `"${schema}"`;
}
