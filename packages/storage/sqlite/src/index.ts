import type { GraphStorageProvider } from '@caeher/knowledge-graph-contracts';

import {
  createSqliteGraphStorage,
  inspectSqliteGraphStorage,
  type SqliteGraphStorageOptions,
} from './create-sqlite-graph-storage.js';

export {
  createSqliteGraphStorage,
  inspectSqliteGraphStorage,
  type SqliteGraphStorageOptions,
};
export {
  CURRENT_SQLITE_SCHEMA_VERSION,
  migrateSqliteSchema,
  readSqliteSchemaVersion,
} from './schema.js';

function constructorFor<O, P extends object>(
  create: (options?: O) => P,
): new (options?: O) => P {
  return class {
    constructor(options?: O) {
      return create(options);
    }
  } as unknown as new (options?: O) => P;
}

/** Equivale a {@link createSqliteGraphStorage}. */
export const SqliteGraphStorage: new (
  options?: SqliteGraphStorageOptions,
) => GraphStorageProvider = constructorFor(createSqliteGraphStorage);
