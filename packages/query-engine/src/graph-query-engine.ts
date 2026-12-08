import type { GraphStorageTraversalStep } from '@caeher/knowledge-graph-contracts';

import {
  createFluentGraphQuery,
  type FluentGraphQuery,
} from './fluent-graph-query.js';
import type { GraphQuerySource } from './graph-query-source.js';
import type { GraphQueryEngineContext } from './query-engine-context.js';
import { createTextSearchIndex } from './text-search-index.js';
import { traverseWithNativeOrGeneric } from './generic-traversal.js';
import { expandNeighborhood } from './neighborhoods.js';
import { findShortestPath } from './shortest-path.js';
import {
  extractSubgraphFromSnapshot,
  extractSubgraphFromSource,
} from './subgraph.js';
import type {
  GraphSubgraph,
  GraphTraversalOptions,
  NeighborhoodOptions,
  NeighborhoodResult,
  ShortestPathOptions,
  ShortestPathResult,
  SubgraphExtractionOptions,
} from './types.js';

export interface GraphQueryEngine {
  readonly source: GraphQuerySource;
  traverseBfs(
    options: GraphTraversalOptions,
  ): AsyncGenerator<GraphStorageTraversalStep>;
  traverseDfs(
    options: GraphTraversalOptions,
  ): AsyncGenerator<GraphStorageTraversalStep>;
  neighborhood(options: NeighborhoodOptions): Promise<NeighborhoodResult>;
  shortestPath(
    options: ShortestPathOptions,
  ): Promise<ShortestPathResult | null>;
  extractSubgraph(options: SubgraphExtractionOptions): Promise<GraphSubgraph>;
  query(): FluentGraphQuery;
}

export function createGraphQueryEngine(
  source: GraphQuerySource,
  options: GraphQueryEngineContext = {},
): GraphQueryEngine {
  const context: GraphQueryEngineContext = {
    ...options,
    textIndex: options.textIndex ?? createTextSearchIndex(),
  };
  return {
    source,
    traverseBfs(options) {
      return traverseWithNativeOrGeneric(source, options, 'bfs');
    },
    traverseDfs(options) {
      return traverseWithNativeOrGeneric(source, options, 'dfs');
    },
    neighborhood(options) {
      return expandNeighborhood(source, options);
    },
    shortestPath(options) {
      return findShortestPath(source, options);
    },
    extractSubgraph(options) {
      return extractSubgraphFromSource(source, options);
    },
    query() {
      return createFluentGraphQuery(source, {}, context);
    },
  };
}

export { extractSubgraphFromSnapshot };
