import type { GraphStorageProvider } from '@knowledge-graph/contracts';
import {
  createFluentGraphQuery,
  createStorageGraphQuerySource,
  type FluentGraphQuery,
} from '@knowledge-graph/query-engine';

import type { KnowledgeGraph } from './knowledge-graph-types.js';

export function createGraphQueryFacade(
  graph: KnowledgeGraph,
): FluentGraphQuery {
  const storage = graph.requireProvider(
    'graph-storage',
  ) as GraphStorageProvider;
  const ctx = graph.createProcessingContext();
  const source = createStorageGraphQuerySource({ storage, ctx });
  return createFluentGraphQuery(source);
}
