import type { Pool, PoolClient } from 'pg';

import { quoteIdent } from './quote-ident.js';

export const CURRENT_POSTGRES_SCHEMA_VERSION = 2;
export const POSTGRES_MIGRATION_LOCK_CLASS = 1_802_084_467;

export interface PostgresMigration {
  readonly version: number;
  statements(schema: string): readonly string[];
}

function mergeProvenanceFunction(schema: string): string {
  const s = quoteIdent(schema, 'schema');
  return `CREATE OR REPLACE FUNCTION ${s}.merge_provenance(existing jsonb, incoming jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(
    jsonb_agg(picked.elem ORDER BY picked.keep_ord),
    '[]'::jsonb
  )
  FROM (
    SELECT DISTINCT ON (fingerprint)
      elem,
      keep_ord
    FROM (
      SELECT
        elem,
        jsonb_build_object(
          'origin', elem->'origin',
          'provider', elem->'provider',
          'method', elem->'method',
          'documentId', elem->'documentId',
          'chunkId', elem->'chunkId',
          'textRange', elem->'textRange'
        ) AS fingerprint,
        COALESCE((elem->>'confidence')::double precision, -1) AS confidence,
        ordinality AS keep_ord
      FROM jsonb_array_elements(
        COALESCE(existing, '[]'::jsonb) || COALESCE(incoming, '[]'::jsonb)
      ) WITH ORDINALITY AS t(elem, ordinality)
    ) exploded
    ORDER BY fingerprint, confidence DESC, keep_ord
  ) picked
$$`;
}

function v1Statements(schema: string): readonly string[] {
  const s = quoteIdent(schema, 'schema');
  return [
    `CREATE TABLE ${s}.graph_metadata (
      workspace TEXT NOT NULL,
      schema_version TEXT NOT NULL,
      title TEXT,
      description TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      properties JSONB NOT NULL,
      PRIMARY KEY (workspace)
    )`,
    `CREATE TABLE ${s}.nodes (
      workspace TEXT NOT NULL,
      id TEXT NOT NULL COLLATE "C",
      type TEXT NOT NULL,
      label TEXT NOT NULL,
      aliases JSONB NOT NULL,
      content TEXT,
      weight DOUBLE PRECISION NOT NULL,
      properties JSONB NOT NULL,
      metadata JSONB NOT NULL,
      provenance JSONB NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (workspace, id)
    )`,
    `CREATE INDEX nodes_type_idx ON ${s}.nodes (workspace, type)`,
    `CREATE INDEX nodes_properties_gin ON ${s}.nodes USING GIN (properties)`,
    `CREATE TABLE ${s}.edges (
      workspace TEXT NOT NULL,
      id TEXT NOT NULL COLLATE "C",
      source TEXT NOT NULL,
      target TEXT NOT NULL,
      type TEXT NOT NULL,
      directed BOOLEAN NOT NULL,
      weight DOUBLE PRECISION NOT NULL,
      confidence DOUBLE PRECISION NOT NULL,
      properties JSONB NOT NULL,
      metadata JSONB NOT NULL,
      provenance JSONB NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (workspace, id)
    )`,
    `CREATE INDEX edges_type_idx ON ${s}.edges (workspace, type)`,
    `CREATE INDEX edges_source_idx ON ${s}.edges (workspace, source)`,
    `CREATE INDEX edges_target_idx ON ${s}.edges (workspace, target)`,
    `CREATE INDEX edges_properties_gin ON ${s}.edges USING GIN (properties)`,
    `CREATE TABLE ${s}.communities (
      workspace TEXT NOT NULL,
      id TEXT NOT NULL COLLATE "C",
      label TEXT,
      member_node_ids JSONB NOT NULL,
      properties JSONB NOT NULL,
      metadata JSONB NOT NULL,
      PRIMARY KEY (workspace, id)
    )`,
    `CREATE TABLE ${s}.documents (
      workspace TEXT NOT NULL,
      document_id TEXT NOT NULL COLLATE "C",
      title TEXT,
      mime_type TEXT,
      byte_length INTEGER,
      checksum TEXT,
      properties JSONB NOT NULL,
      metadata JSONB NOT NULL,
      ingested_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (workspace, document_id)
    )`,
    mergeProvenanceFunction(schema),
  ];
}

function v2Statements(schema: string): readonly string[] {
  const s = quoteIdent(schema, 'schema');
  return [
    `ALTER TABLE ${s}.nodes
      ADD COLUMN search_vector tsvector
      GENERATED ALWAYS AS (
        setweight(to_tsvector('simple', coalesce(label, '')), 'A') ||
        setweight(to_tsvector('simple', coalesce(content, '')), 'B')
      ) STORED`,
    `CREATE INDEX nodes_search_idx ON ${s}.nodes USING GIN (search_vector)`,
  ];
}

export const POSTGRES_MIGRATIONS: readonly PostgresMigration[] = [
  { version: 1, statements: v1Statements },
  { version: 2, statements: v2Statements },
];

export async function migratePostgresSchema(
  pool: Pool,
  schema: string,
  targetVersion: number = CURRENT_POSTGRES_SCHEMA_VERSION,
): Promise<void> {
  const client = await pool.connect();
  try {
    await migratePostgresSchemaWithClient(client, schema, targetVersion);
  } finally {
    client.release();
  }
}

export async function migratePostgresSchemaWithClient(
  client: PoolClient,
  schema: string,
  targetVersion: number = CURRENT_POSTGRES_SCHEMA_VERSION,
): Promise<void> {
  const quoted = quoteIdent(schema, 'schema');
  await client.query('BEGIN');
  try {
    await client.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
      POSTGRES_MIGRATION_LOCK_CLASS,
      schema,
    ]);
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${quoted}`);
    await client.query(`CREATE TABLE IF NOT EXISTS ${quoted}.schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL
    )`);
    const current = await readPostgresSchemaVersionWithClient(client, schema);
    const pending = POSTGRES_MIGRATIONS.filter(
      (migration) =>
        migration.version > current && migration.version <= targetVersion,
    );
    for (const migration of pending) {
      for (const statement of migration.statements(schema)) {
        await client.query(statement);
      }
      await client.query(
        `INSERT INTO ${quoted}.schema_migrations (version, applied_at)
         VALUES ($1, NOW())`,
        [migration.version],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

export async function readPostgresSchemaVersion(
  pool: Pool,
  schema: string,
): Promise<number> {
  const client = await pool.connect();
  try {
    return await readPostgresSchemaVersionWithClient(client, schema);
  } finally {
    client.release();
  }
}

export async function readPostgresSchemaVersionWithClient(
  client: PoolClient,
  schema: string,
): Promise<number> {
  const quoted = quoteIdent(schema, 'schema');
  const result = await client.query<{ version: number | string | null }>(
    `SELECT COALESCE(MAX(version), 0)::int AS version
     FROM ${quoted}.schema_migrations`,
  );
  const value = result.rows[0]?.version;
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    return Number(value);
  }
  return 0;
}
