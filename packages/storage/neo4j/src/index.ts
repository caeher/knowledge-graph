import type { GraphStorageProvider } from '@knowledge-graph/contracts';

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
export { SCHEMA_STATEMENTS, initializeNeo4jSchema } from './schema.js';
export {
  KG_COMMUNITY_LABEL,
  KG_DOCUMENT_LABEL,
  KG_GRAPH_META_LABEL,
  KG_NODE_LABEL,
  MAX_TRAVERSAL_HOPS,
  NODE_TEXT_INDEX,
} from './labels.js';
export {
  assertSafeHopBound,
  compileGraphStorageFilter,
  compileListEdgesQuery,
  compileListNodesQuery,
  compileNeighborEdgesQuery,
  compileTraversalQuery,
  compileUpsertEdgeQuery,
  compileUpsertNodeQuery,
  resolveDirection,
  type CompiledCypher,
} from './compile-cypher.js';
export {
  encodeJson,
  flattenedFieldKey,
  flattenJsonObject,
  nodePropertyMap,
  edgePropertyMap,
} from './properties.js';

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
