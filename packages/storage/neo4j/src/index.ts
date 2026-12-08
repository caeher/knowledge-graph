import type { GraphStorageProvider } from '@caeher/knowledge-graph-contracts';

import {
  createNeo4jGraphStorage,
  inspectNeo4jGraphStorage,
  type Neo4jGraphStorageDiagnostics,
  type Neo4jGraphStorageOptions,
} from './create-neo4j-graph-storage.js';

export {
  createNeo4jGraphStorage,
  inspectNeo4jGraphStorage,
  type Neo4jGraphStorageDiagnostics,
  type Neo4jGraphStorageOptions,
};

function constructorFor<O, P extends object>(
  create: (options?: O) => P,
): new (options?: O) => P {
  return class {
    constructor(options?: O) {
      return create(options);
    }
  } as unknown as new (options?: O) => P;
}

/** Equivale a {@link createNeo4jGraphStorage}. */
export const Neo4jGraphStorage: new (
  options?: Neo4jGraphStorageOptions,
) => GraphStorageProvider = constructorFor(createNeo4jGraphStorage);
