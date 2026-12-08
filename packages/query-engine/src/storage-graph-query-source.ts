import {
  supports,
  type GraphStorageProvider,
  type GraphStorageTraversalQuery,
  type GraphStorageTraversalStep,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import type { GraphQuerySource } from './graph-query-source.js';

export interface StorageGraphQuerySourceOptions {
  readonly storage: GraphStorageProvider;
  readonly ctx: ProcessingContext;
  readonly maxElements?: number | undefined;
}

export function createStorageGraphQuerySource(
  options: StorageGraphQuerySourceOptions,
): GraphQuerySource {
  const { storage, ctx, maxElements } = options;
  const supportsNative = supports(storage, 'native-traversal');
  if (!supportsNative) {
    return {
      signal: ctx.signal,
      maxElements,
      supportsNativeTraversal: false,
      getNeighbors(query) {
        return storage.getNeighbors(query, ctx);
      },
      async getNode(id) {
        const [node] = await storage.getNodes([id], ctx);
        return node;
      },
      getNodes(ids) {
        return storage.getNodes(ids, ctx);
      },
      listNodes(query) {
        return storage.listNodes(query, ctx);
      },
      countNodes(query) {
        return storage.countNodes(query, ctx);
      },
      async getCommunity(id) {
        const [community] = await storage.getCommunities([id], ctx);
        return community;
      },
    };
  }
  const sourceWithNative: GraphQuerySource = {
    signal: ctx.signal,
    maxElements,
    supportsNativeTraversal: true,
    getNeighbors(query) {
      return storage.getNeighbors(query, ctx);
    },
    async getNode(id) {
      const [node] = await storage.getNodes([id], ctx);
      return node;
    },
    getNodes(ids) {
      return storage.getNodes(ids, ctx);
    },
    listNodes(query) {
      return storage.listNodes(query, ctx);
    },
    countNodes(query) {
      return storage.countNodes(query, ctx);
    },
    async getCommunity(id) {
      const [community] = await storage.getCommunities([id], ctx);
      return community;
    },
    traverseNative(
      query: GraphStorageTraversalQuery,
    ): AsyncIterable<GraphStorageTraversalStep> {
      return storage.traverse(query, ctx);
    },
  };
  return sourceWithNative;
}
