import type { GraphStorageProvider } from '@caeher/knowledge-graph-contracts';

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
  readPostgresSchemaVersion,
} from './schema.js';
export { DEFAULT_POSTGRES_SCHEMA } from './quote-ident.js';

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
