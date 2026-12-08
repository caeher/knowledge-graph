import type { GraphStorageProvider } from '@knowledge-graph/contracts';

import {
  createPostgresGraphStorage,
  inspectPostgresGraphStorage,
  type PostgresGraphStorageDiagnostics,
  type PostgresGraphStorageOptions,
} from './create-postgres-graph-storage.js';

export {
  createPostgresGraphStorage,
  inspectPostgresGraphStorage,
  type PostgresGraphStorageDiagnostics,
  type PostgresGraphStorageOptions,
};
export {
  CURRENT_POSTGRES_SCHEMA_VERSION,
  migratePostgresSchema,
  migratePostgresSchemaWithClient,
  readPostgresSchemaVersion,
  POSTGRES_MIGRATION_LOCK_CLASS,
  POSTGRES_MIGRATIONS,
} from './schema.js';
export {
  compileGraphStorageFilter,
  compileRecursiveTraversalSql,
  qualifyTables,
  toJsonbPath,
  toPgPlaceholders,
  type CompiledSql,
  type PostgresTableNames,
} from './compile-sql.js';
export {
  DEFAULT_POSTGRES_SCHEMA,
  assertPostgresIdent,
  quoteIdent,
  resolvePostgresSchema,
} from './quote-ident.js';

function constructorFor<O, P extends object>(
  create: (options?: O) => P,
): new (options?: O) => P {
  return class {
    constructor(options?: O) {
      return create(options);
    }
  } as unknown as new (options?: O) => P;
}

/** Equivale a {@link createPostgresGraphStorage}. */
export const PostgresGraphStorage: new (
  options?: PostgresGraphStorageOptions,
) => GraphStorageProvider = constructorFor(createPostgresGraphStorage);
