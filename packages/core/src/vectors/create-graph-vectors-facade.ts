import type { ProcessingContext } from '@caeher/knowledge-graph-contracts';

import type { KnowledgeGraph } from '../knowledge-graph-types.js';
import type { VectorIndexServiceDeps } from './vector-index-service.js';
import {
  reindexVectorItems,
  resolveVectorSearchCollection,
} from './vector-index-service.js';
import type {
  VectorReindexOptions,
  VectorReindexReport,
} from './vector-index-types.js';

export interface GraphVectorsFacade {
  readonly graph: KnowledgeGraph;
  resolveActiveCollection(
    partial?: Pick<ProcessingContext, 'signal'>,
  ): Promise<string>;
  reindex(options: VectorReindexOptions): Promise<VectorReindexReport>;
}

export interface CreateGraphVectorsFacadeDeps {
  get graph(): KnowledgeGraph;
  readonly index: VectorIndexServiceDeps;
  readonly createContext: () => ProcessingContext;
}

export function createGraphVectorsFacade(
  facadeDeps: CreateGraphVectorsFacadeDeps,
): GraphVectorsFacade {
  return {
    get graph() {
      return facadeDeps.graph;
    },
    async resolveActiveCollection(partial) {
      const ctx = facadeDeps.createContext();
      if (partial?.signal !== undefined) {
        return resolveVectorSearchCollection(facadeDeps.index, {
          ...ctx,
          signal: partial.signal,
        });
      }
      return resolveVectorSearchCollection(facadeDeps.index, ctx);
    },
    async reindex(options) {
      const ctx = facadeDeps.createContext();
      return reindexVectorItems(
        facadeDeps.index,
        options,
        options.signal !== undefined ? { ...ctx, signal: options.signal } : ctx,
      );
    },
  };
}
