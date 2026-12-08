import { KnowledgeGraphConfigurationError } from '@caeher/knowledge-graph-contracts';
import type { Pool } from 'pg';

import { quoteIdent } from './quote-ident.js';

/** Primera versión con índices HNSW. */
export const MIN_PGVECTOR_VERSION = '0.5.0';
/** Primera versión con `halfvec`. */
export const MIN_HALFVEC_VERSION = '0.7.0';
/** Primera versión con exploración iterativa de índices filtrados. */
export const MIN_ITERATIVE_SCAN_VERSION = '0.8.0';

export interface PgVectorExtension {
  readonly version: string;
  /** Esquema donde está instalada, entre comillas: puede no estar en `search_path`. */
  readonly schema: string;
}

export function isVersionAtLeast(version: string, minimum: string): boolean {
  const left = version.split('.').map(Number);
  const right = minimum.split('.').map(Number);
  for (let index = 0; index < right.length; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) {
      return difference > 0;
    }
  }
  return true;
}

async function readExtension(
  pool: Pool,
): Promise<PgVectorExtension | undefined> {
  const result = await pool.query<{ version: string; schema: string }>(
    `SELECT e.extversion AS version, quote_ident(n.nspname) AS schema
     FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
     WHERE e.extname = 'vector'`,
  );
  return result.rows[0];
}

/** Localiza la extensión `vector`, la crea si se permite y comprueba su versión. */
export async function ensurePgVectorExtension(
  pool: Pool,
  create: boolean,
): Promise<PgVectorExtension> {
  let extension = await readExtension(pool);
  if (extension === undefined && create) {
    try {
      await pool.query('CREATE EXTENSION IF NOT EXISTS vector');
    } catch (error) {
      // Otra conexión pudo crearla a la vez: solo falla si sigue sin existir.
      extension = await readExtension(pool);
      if (extension === undefined) {
        throw new KnowledgeGraphConfigurationError(
          'The PostgreSQL extension "vector" could not be created. Install pgvector on the server ' +
            '(for example, use the "pgvector/pgvector" image or the "postgresql-16-pgvector" package) ' +
            'and run "CREATE EXTENSION vector;" in this database with a role allowed to create extensions.',
          { cause: error },
        );
      }
    }
    extension ??= await readExtension(pool);
  }
  if (extension === undefined) {
    throw new KnowledgeGraphConfigurationError(
      'The PostgreSQL extension "vector" is not installed in this database. Run "CREATE EXTENSION vector;" ' +
        'with a role allowed to create extensions, or leave "createExtension" enabled.',
    );
  }
  assertExtensionVersion(extension.version, MIN_PGVECTOR_VERSION, 'storage');
  return extension;
}

export function assertExtensionVersion(
  version: string,
  minimum: string,
  feature: string,
): void {
  if (isVersionAtLeast(version, minimum)) {
    return;
  }
  throw new KnowledgeGraphConfigurationError(
    `pgvector ${version} is too old for ${feature}: version ${minimum} or later is required. ` +
      'Upgrade the pgvector package on the server and run "ALTER EXTENSION vector UPDATE;" in this database.',
    { context: { version, minimum, feature } },
  );
}

export const CATALOG_TABLE = 'vector_collections';
const LOCK_CLASS = 1_802_084_468;

export async function ensureCatalog(pool: Pool, schema: string): Promise<void> {
  const quoted = quoteIdent(schema, 'schema');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
      LOCK_CLASS,
      schema,
    ]);
    const existing = await client.query(
      'SELECT 1 FROM information_schema.schemata WHERE schema_name = $1',
      [schema],
    );
    if (existing.rows.length === 0) {
      await client.query(`CREATE SCHEMA IF NOT EXISTS ${quoted}`);
    }
    await client.query(`CREATE TABLE IF NOT EXISTS ${quoted}.${CATALOG_TABLE} (
      workspace TEXT NOT NULL,
      name TEXT NOT NULL COLLATE "C",
      table_name TEXT NOT NULL,
      model TEXT NOT NULL,
      dimensions INTEGER NOT NULL,
      metric TEXT NOT NULL,
      normalization TEXT NOT NULL,
      column_type TEXT NOT NULL,
      PRIMARY KEY (workspace, name)
    )`);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
