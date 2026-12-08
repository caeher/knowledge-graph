import {
  assertNotCancelled,
  assertVectorCollectionSpacesCompatible,
  assertVectorDimensions,
  assertVectorStorageFilterSupported,
  assertVectorStorageMetricSupported,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
  matchesVectorStorageFilter,
  type ProcessingContext,
  type VectorCollectionSpec,
  type VectorCollectionVectorSpace,
  type VectorCountQuery,
  type VectorFilter,
  type VectorFilterLeafOperator,
  type VectorListQuery,
  type VectorMatch,
  type VectorQuery,
  type VectorRecord,
  type VectorStoragePage,
  type VectorStorageProvider,
  type VectorStoredRecord,
} from '@caeher/knowledge-graph-contracts';
import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

import { pageById, sortIds } from './listing.js';
import { normalizeToNumberArray } from './vector-normalize.js';
import { scoreStoredVector } from './vector-scoring-buffer.js';
import { VectorSlotBuffer } from './vector-slot-buffer.js';
import {
  selectTopKByScore,
  type VectorTopKCandidate,
} from './vector-top-k-heap.js';

export interface InMemoryVectorStorageOptions {
  readonly name?: string | undefined;
  readonly capabilities?: VectorStorageProvider['capabilities'];
  readonly maxDimensions?: number | undefined;
}

interface CollectionState {
  spec: VectorCollectionVectorSpace;
  buffer: VectorSlotBuffer;
}

interface VectorWorkspaceState {
  collections: Map<string, CollectionState>;
}

const ALL_FILTER_OPERATORS: readonly VectorFilterLeafOperator[] = [
  'eq',
  'ne',
  'in',
  'gt',
  'gte',
  'lt',
  'lte',
  'exists',
];

const DEFAULT_CAPABILITIES: VectorStorageProvider['capabilities'] = [
  'exact-search',
  'pre-filter',
  'strong-consistency',
];

function workspaceKey(ctx: ProcessingContext): string {
  return ctx.workspace.root;
}

function cloneMetadata(metadata: JsonObject | undefined): JsonObject {
  return metadata === undefined ? {} : structuredClone(metadata);
}

export function createInMemoryVectorStorage(
  options: InMemoryVectorStorageOptions = {},
): VectorStorageProvider {
  const capabilities = options.capabilities ?? DEFAULT_CAPABILITIES;
  const maxDimensions = options.maxDimensions;
  const workspaces = new Map<string, VectorWorkspaceState>();

  function getWorkspace(ctx: ProcessingContext): VectorWorkspaceState {
    assertNotCancelled(ctx);
    const key = workspaceKey(ctx);
    let state = workspaces.get(key);
    if (state === undefined) {
      state = { collections: new Map() };
      workspaces.set(key, state);
    }
    return state;
  }

  function getCollection(
    ctx: ProcessingContext,
    collectionName: string,
  ): CollectionState {
    const collection = getWorkspace(ctx).collections.get(collectionName);
    if (collection === undefined) {
      throw new KnowledgeGraphNotFoundError(
        `Vector collection "${collectionName}" does not exist in workspace "${workspaceKey(ctx)}".`,
        { context: { collection: collectionName } },
      );
    }
    return collection;
  }

  function assertFilterSupported(filter: VectorFilter | undefined): void {
    assertVectorStorageFilterSupported(provider, filter);
  }

  const provider: VectorStorageProvider = {
    name: options.name ?? 'in-memory-vector-storage',
    version: '0.0.0',
    kind: 'vector-storage',
    execution: 'local',
    capabilities,
    vectorStorageLimits: {
      maxDimensions,
      supportedMetrics: ['cosine', 'dot', 'euclidean'],
      supportedFilterOperators: ALL_FILTER_OPERATORS,
    },

    async ensureCollection(
      spec: VectorCollectionSpec,
      ctx: ProcessingContext,
    ): Promise<void> {
      assertVectorStorageMetricSupported(provider, spec.vectorSpace.metric);
      if (
        maxDimensions !== undefined &&
        spec.vectorSpace.dimensions > maxDimensions
      ) {
        throw new KnowledgeGraphConfigurationError(
          `Vector dimension ${String(spec.vectorSpace.dimensions)} exceeds provider max ${String(maxDimensions)}.`,
          {
            context: {
              collection: spec.name,
              dimensions: spec.vectorSpace.dimensions,
              maxDimensions,
            },
          },
        );
      }

      const workspace = getWorkspace(ctx);
      const existing = workspace.collections.get(spec.name);
      if (existing === undefined) {
        workspace.collections.set(spec.name, {
          spec: spec.vectorSpace,
          buffer: new VectorSlotBuffer(spec.vectorSpace.dimensions),
        });
        return;
      }
      assertVectorCollectionSpacesCompatible(
        spec.name,
        existing.spec,
        spec.vectorSpace,
      );
    },

    async listCollections(
      ctx: ProcessingContext,
    ): Promise<readonly VectorCollectionSpec[]> {
      return [...getWorkspace(ctx).collections].map(([name, { spec }]) => ({
        name,
        vectorSpace: { ...spec },
      }));
    },

    async dropCollection(
      collection: string,
      ctx: ProcessingContext,
    ): Promise<void> {
      getWorkspace(ctx).collections.delete(collection);
    },

    async upsert(
      collection: string,
      records: readonly VectorRecord[],
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = getCollection(ctx, collection);
      for (const [index, record] of records.entries()) {
        assertVectorDimensions(
          state.spec.dimensions,
          record.vector,
          `${collection}[${String(index)}].vector`,
        );
      }
      for (const record of records) {
        state.buffer.upsert(
          record.id,
          record.vector,
          state.spec.normalization,
          cloneMetadata(record.metadata),
        );
      }
    },

    async get(
      collection: string,
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (VectorStoredRecord | undefined)[]> {
      const state = getCollection(ctx, collection);
      return ids.map((id) => {
        const stored = state.buffer.records.get(id);
        if (stored === undefined) {
          return undefined;
        }
        return {
          id: stored.id,
          vector: state.buffer.readVector(stored.slot),
          metadata: cloneMetadata(stored.metadata),
        };
      });
    },

    async delete(
      collection: string,
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<void> {
      const state = getCollection(ctx, collection);
      for (const id of ids) {
        state.buffer.delete(id);
      }
    },

    async deleteByFilter(
      collection: string,
      filter: VectorFilter,
      ctx: ProcessingContext,
    ): Promise<void> {
      assertFilterSupported(filter);
      const state = getCollection(ctx, collection);
      for (const [id, record] of [...state.buffer.records.entries()]) {
        if (matchesVectorStorageFilter(filter, record.metadata)) {
          state.buffer.delete(id);
        }
      }
    },

    async query(
      collection: string,
      query: VectorQuery,
      ctx: ProcessingContext,
    ): Promise<readonly VectorMatch[]> {
      assertFilterSupported(query.filter);
      const state = getCollection(ctx, collection);
      assertVectorDimensions(
        state.spec.dimensions,
        query.vector,
        `${collection}.query.vector`,
      );
      const queryVector = normalizeToNumberArray(
        state.spec.normalization,
        query.vector,
      );

      const filteredCandidates: VectorTopKCandidate[] = [];
      for (const record of state.buffer.records.values()) {
        if (
          query.filter !== undefined &&
          !matchesVectorStorageFilter(query.filter, record.metadata)
        ) {
          continue;
        }
        const score = scoreStoredVector(
          state.spec.metric,
          queryVector,
          state.buffer.viewVector(record.slot),
        );
        if (query.minScore !== undefined && score < query.minScore) {
          continue;
        }
        filteredCandidates.push({ id: record.id, score });
      }

      const topK = selectTopKByScore(filteredCandidates, query.limit);
      return topK.map((entry) => {
        const stored = state.buffer.records.get(entry.id)!;
        const match: VectorMatch =
          query.includeVectors === true
            ? {
                id: entry.id,
                score: entry.score,
                metadata: cloneMetadata(stored.metadata),
                vector: state.buffer.readVector(stored.slot),
              }
            : {
                id: entry.id,
                score: entry.score,
                metadata: cloneMetadata(stored.metadata),
              };
        return match;
      });
    },

    async count(
      collection: string,
      query: VectorCountQuery | undefined,
      ctx: ProcessingContext,
    ): Promise<number> {
      assertFilterSupported(query?.filter);
      const state = getCollection(ctx, collection);
      if (query?.filter === undefined) {
        return state.buffer.size;
      }
      let total = 0;
      for (const record of state.buffer.records.values()) {
        if (matchesVectorStorageFilter(query.filter, record.metadata)) {
          total += 1;
        }
      }
      return total;
    },

    async list(
      collection: string,
      query: VectorListQuery,
      ctx: ProcessingContext,
    ): Promise<VectorStoragePage<VectorStoredRecord>> {
      assertFilterSupported(query.filter);
      const state = getCollection(ctx, collection);
      const ids = sortIds(
        [...state.buffer.records.values()]
          .filter((record) =>
            query.filter === undefined
              ? true
              : matchesVectorStorageFilter(query.filter, record.metadata),
          )
          .map((record) => record.id),
      );
      const page = pageById(
        ids.map((id) => {
          const record = state.buffer.records.get(id)!;
          return {
            id: record.id,
            vector: state.buffer.readVector(record.slot),
            metadata: cloneMetadata(record.metadata),
          };
        }),
        query.cursor,
        query.limit,
      );
      return page;
    },
  };

  return provider;
}
