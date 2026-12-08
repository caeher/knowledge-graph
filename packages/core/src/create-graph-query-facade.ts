import type {
  AnalyticsProvider,
  EmbeddingProvider,
  GraphStorageProvider,
  VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import {
  createFluentGraphQuery,
  createStorageGraphQuerySource,
  type FluentGraphQuery,
  type TextSearchIndex,
} from '@caeher/knowledge-graph-query-engine';

import type { KnowledgeGraph } from './knowledge-graph-types.js';
import { optionalProvider } from './optional-provider.js';

export function createGraphQueryFacade(
  graph: KnowledgeGraph,
  textIndex: TextSearchIndex,
): FluentGraphQuery {
  const storage = graph.requireProvider(
    'graph-storage',
  ) as GraphStorageProvider;
  const ctx = graph.createProcessingContext();
  const vectorStorage = optionalProvider<VectorStorageProvider>(
    graph.providers,
    'vector-storage',
  );
  return createFluentGraphQuery(
    createStorageGraphQuerySource({
      storage,
      ctx,
      maxElements: graph.limits.maxGraphElements,
    }),
    {},
    {
      textIndex,
      analytics: optionalProvider<AnalyticsProvider>(
        graph.providers,
        'analytics',
      ),
      analyticsCtx: ctx,
      ...(vectorStorage === undefined
        ? {}
        : {
            semantic: {
              storage: vectorStorage,
              embedding: optionalProvider<EmbeddingProvider>(
                graph.providers,
                'embedding',
              ),
              ctx,
            },
          }),
    },
  );
}
