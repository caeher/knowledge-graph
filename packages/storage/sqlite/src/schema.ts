import type { DatabaseSync } from 'node:sqlite';

export const CURRENT_SQLITE_SCHEMA_VERSION = 2;

export interface SqliteMigration {
  readonly version: number;
  readonly statements: readonly string[];
}

const MIGRATION_V1_STATEMENTS = [
  `CREATE TABLE graph_metadata (
    workspace TEXT PRIMARY KEY NOT NULL,
    schema_version TEXT NOT NULL,
    title TEXT,
    description TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    properties TEXT NOT NULL
  )`,
  `CREATE TABLE nodes (
    workspace TEXT NOT NULL,
    id TEXT NOT NULL,
    type TEXT NOT NULL,
    label TEXT NOT NULL,
    aliases TEXT NOT NULL,
    content TEXT,
    weight REAL NOT NULL,
    properties TEXT NOT NULL,
    metadata TEXT NOT NULL,
    provenance TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (workspace, id)
  )`,
  `CREATE INDEX nodes_type_idx ON nodes (workspace, type)`,
  `CREATE TABLE edges (
    workspace TEXT NOT NULL,
    id TEXT NOT NULL,
    source TEXT NOT NULL,
    target TEXT NOT NULL,
    type TEXT NOT NULL,
    directed INTEGER NOT NULL,
    weight REAL NOT NULL,
    confidence REAL NOT NULL,
    properties TEXT NOT NULL,
    metadata TEXT NOT NULL,
    provenance TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (workspace, id)
  )`,
  `CREATE INDEX edges_type_idx ON edges (workspace, type)`,
  `CREATE INDEX edges_source_idx ON edges (workspace, source)`,
  `CREATE INDEX edges_target_idx ON edges (workspace, target)`,
  `CREATE TABLE communities (
    workspace TEXT NOT NULL,
    id TEXT NOT NULL,
    label TEXT,
    member_node_ids TEXT NOT NULL,
    properties TEXT NOT NULL,
    metadata TEXT NOT NULL,
    PRIMARY KEY (workspace, id)
  )`,
  `CREATE TABLE documents (
    workspace TEXT NOT NULL,
    document_id TEXT NOT NULL,
    title TEXT,
    mime_type TEXT,
    byte_length INTEGER,
    checksum TEXT,
    properties TEXT NOT NULL,
    metadata TEXT NOT NULL,
    ingested_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (workspace, document_id)
  )`,
] as const;

const MIGRATION_V2_STATEMENTS = [
  `CREATE VIRTUAL TABLE nodes_fts USING fts5(
    workspace UNINDEXED,
    id UNINDEXED,
    label,
    content,
    tokenize = 'unicode61'
  )`,
  `CREATE TRIGGER nodes_fts_ai AFTER INSERT ON nodes BEGIN
    INSERT INTO nodes_fts(workspace, id, label, content)
    VALUES (new.workspace, new.id, new.label, COALESCE(new.content, ''));
  END`,
  `CREATE TRIGGER nodes_fts_ad AFTER DELETE ON nodes BEGIN
    DELETE FROM nodes_fts WHERE workspace = old.workspace AND id = old.id;
  END`,
  `CREATE TRIGGER nodes_fts_au AFTER UPDATE ON nodes BEGIN
    DELETE FROM nodes_fts WHERE workspace = old.workspace AND id = old.id;
    INSERT INTO nodes_fts(workspace, id, label, content)
    VALUES (new.workspace, new.id, new.label, COALESCE(new.content, ''));
  END`,
  `INSERT INTO nodes_fts(workspace, id, label, content)
    SELECT workspace, id, label, COALESCE(content, '') FROM nodes`,
] as const;

export const SQLITE_MIGRATIONS: readonly SqliteMigration[] = [
  { version: 1, statements: MIGRATION_V1_STATEMENTS },
  { version: 2, statements: MIGRATION_V2_STATEMENTS },
];

export function migrateSqliteSchema(
  db: DatabaseSync,
  targetVersion: number = CURRENT_SQLITE_SCHEMA_VERSION,
): void {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY NOT NULL,
    applied_at TEXT NOT NULL
  )`);
  const currentRow = db
    .prepare(
      'SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations',
    )
    .get();
  let current =
    typeof currentRow?.['version'] === 'number' ? currentRow['version'] : 0;
  const pending = SQLITE_MIGRATIONS.filter(
    (migration) =>
      migration.version > current && migration.version <= targetVersion,
  );
  if (pending.length === 0) {
    return;
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const migration of pending) {
      for (const statement of migration.statements) {
        db.exec(statement);
      }
      db.prepare(
        'INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)',
      ).run(migration.version, new Date().toISOString());
      current = migration.version;
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function readSqliteSchemaVersion(db: DatabaseSync): number {
  const row = db
    .prepare(
      'SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations',
    )
    .get();
  return typeof row?.['version'] === 'number' ? row['version'] : 0;
}
