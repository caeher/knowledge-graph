import { KnowledgeGraphConfigurationError } from '@caeher/knowledge-graph-contracts';
import { DatabaseSync } from 'node:sqlite';

const MEMORY_PATH = ':memory:';

export interface OpenSqliteDatabaseOptions {
  readonly path: string;
  readonly busyTimeoutMs: number;
  readonly wal: boolean;
}

export function isMemorySqlitePath(path: string): boolean {
  return path === MEMORY_PATH;
}

export function openSqliteDatabase(
  options: OpenSqliteDatabaseOptions,
): DatabaseSync {
  const timeout = assertBusyTimeout(options.busyTimeoutMs);
  const db = openDatabaseSync(options.path, timeout);
  db.exec(`PRAGMA busy_timeout = ${String(timeout)}`);
  db.exec('PRAGMA foreign_keys = ON');
  if (options.wal && !isMemorySqlitePath(options.path)) {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = NORMAL');
  }
  return db;
}

export function readPragma(
  db: DatabaseSync,
  name: 'journal_mode' | 'busy_timeout',
): string | number | undefined {
  const row = db.prepare(`PRAGMA ${name}`).get();
  if (row === undefined) {
    return undefined;
  }
  if (name === 'journal_mode') {
    const value = row['journal_mode'];
    return typeof value === 'string' ? value : undefined;
  }
  const timeout = row['timeout'] ?? row['busy_timeout'];
  return typeof timeout === 'number' ? timeout : undefined;
}

function openDatabaseSync(path: string, timeout: number): DatabaseSync {
  try {
    return new DatabaseSync(path, {
      timeout,
      enableForeignKeyConstraints: true,
    });
  } catch {
    return new DatabaseSync(path);
  }
}

function assertBusyTimeout(value: number): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new KnowledgeGraphConfigurationError(
      'SQLite busyTimeoutMs must be a non-negative integer.',
      { context: { busyTimeoutMs: value } },
    );
  }
  return value;
}
