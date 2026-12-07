import {
  assertVectorCollectionSpacesCompatible,
  assertVectorDimensions,
  assertVectorStorageFilterSupported,
  matchesVectorStorageFilter,
  vectorSimilarityScore,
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
  type VectorStorageProvider,
  type VectorStoredRecord,
  type VectorStoragePage,
  type EmbeddingNormalization,
  type VectorDistanceMetric,
} from '@knowledge-graph/contracts';
import type { JsonObject } from '@knowledge-graph/graph-model';

export interface MinimalVectorStorageDoubleOptions {
  readonly supportedFilterOperators?: readonly VectorFilterLeafOperator[];
  readonly supportedMetrics?: readonly VectorDistanceMetric[];
}

interface StoredVector {
  readonly id: string;
  readonly vector: readonly number[];
  readonly metadata: JsonObject;
}

interface CollectionState {
  spec: VectorCollectionVectorSpace;
  records: Map<string, StoredVector>;
}

interface WorkspaceState {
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

const ALL_METRICS: readonly VectorDistanceMetric[] = [
  'cosine',
  'dot',
  'euclidean',
];

function workspaceKey(ctx: ProcessingContext): string {
  return ctx.workspace.root;
}

function normalizeVector(
  normalization: EmbeddingNormalization,
  vector: readonly number[],
): number[] {
  switch (normalization) {
    case 'none':
      return [...vector];
    case 'l2':
    case 'unit': {
      let norm = 0;
      for (const value of vector) {
        norm += value * value;
      }
      norm = Math.sqrt(norm);
      if (norm === 0) {
        return [...vector];
      }
      return vector.map((value) => value / norm);
    }
    default: {
      const _exhaustive: never = normalization;
      return _exhaustive;
    }
  }
}

function cloneMetadata(metadata: JsonObject | undefined): JsonObject {
  return metadata === undefined ? {} : { ...metadata };
}

function sortIds(ids: Iterable<string>): string[] {
  return [...ids].sort((a, b) => a.localeCompare(b));
}

function pageIds(
  ids: readonly string[],
  cursor: string | undefined,
  limit: number,
): { readonly pageIds: readonly string[]; readonly nextCursor?: string } {
  const startIndex =
    cursor === undefined
      ? 0
      : ids.findIndex((id) => id.localeCompare(cursor) > 0);
  const from = startIndex === -1 ? ids.length : startIndex;
  const slice = ids.slice(from, from + limit);
  const last = slice.at(-1);
  const hasMore = from + limit < ids.length;
  if (hasMore && last !== undefined) {
    return { pageIds: slice, nextCursor: last };
  }
  return { pageIds: slice };
}

export function createMinimalVectorStorageDouble(
  options: MinimalVectorStorageDoubleOptions = {},
): VectorStorageProvider {
  const supportedFilterOperators =
    options.supportedFilterOperators ?? ALL_FILTER_OPERATORS;
  const supportedMetrics = options.supportedMetrics ?? ALL_METRICS;
  const workspaces = new Map<string, WorkspaceState>();

  function getWorkspace(ctx: ProcessingContext): WorkspaceState {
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
    const workspace = getWorkspace(ctx);
    const collection = workspace.collections.get(collectionName);
    if (collection === undefined) {
      throw new Error(
        `Vector collection "${collectionName}" does not exist in workspace "${workspaceKey(ctx)}".`,
      );
    }
    return collection;
  }

  function assertFilterSupported(filter: VectorFilter | undefined): void {
    assertVectorStorageFilterSupported(provider, filter);
  }

  const provider: VectorStorageProvider = {
    name: 'minimal-vector-storage-double',
    version: '0.0.0',
    kind: 'vector-storage',
    execution: 'local',
    capabilities: [
      'exact-search',
      'pre-filter',
      'post-filter',
      'strong-consistency',
    ],
    vectorStorageLimits: {
      supportedMetrics,
      supportedFilterOperators,
    },

    async ensureCollection(
      spec: VectorCollectionSpec,
      ctx: ProcessingContext,
    ): Promise<void> {
      const workspace = getWorkspace(ctx);
      const existing = workspace.collections.get(spec.name);
      if (existing === undefined) {
        workspace.collections.set(spec.name, {
          spec: spec.vectorSpace,
          records: new Map(),
        });
        return;
      }
      assertVectorCollectionSpacesCompatible(
        spec.name,
        existing.spec,
        spec.vectorSpace,
      );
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
        const vector = normalizeVector(state.spec.normalization, record.vector);
        state.records.set(record.id, {
          id: record.id,
          vector,
          metadata: cloneMetadata(record.metadata),
        });
      }
    },

    async get(
      collection: string,
      ids: readonly string[],
      ctx: ProcessingContext,
    ): Promise<readonly (VectorStoredRecord | undefined)[]> {
      const state = getCollection(ctx, collection);
      return ids.map((id) => {
        const stored = state.records.get(id);
        if (stored === undefined) {
          return undefined;
        }
        return {
          id: stored.id,
          vector: [...stored.vector],
          metadata: { ...stored.metadata },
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
        state.records.delete(id);
      }
    },

    async deleteByFilter(
      collection: string,
      filter: VectorFilter,
      ctx: ProcessingContext,
    ): Promise<void> {
      assertFilterSupported(filter);
      const state = getCollection(ctx, collection);
      for (const [id, record] of [...state.records.entries()]) {
        if (matchesVectorStorageFilter(filter, record.metadata)) {
          state.records.delete(id);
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
      const queryVector = normalizeVector(
        state.spec.normalization,
        query.vector,
      );
      const candidates: VectorMatch[] = [];
      for (const record of state.records.values()) {
        if (
          query.filter !== undefined &&
          !matchesVectorStorageFilter(query.filter, record.metadata)
        ) {
          continue;
        }
        const score = vectorSimilarityScore(
          state.spec.metric,
          queryVector,
          record.vector,
        );
        if (query.minScore !== undefined && score < query.minScore) {
          continue;
        }
        candidates.push(
          query.includeVectors === true
            ? {
                id: record.id,
                score,
                metadata: { ...record.metadata },
                vector: [...record.vector],
              }
            : {
                id: record.id,
                score,
                metadata: { ...record.metadata },
              },
        );
      }
      candidates.sort((left, right) => {
        if (right.score !== left.score) {
          return right.score - left.score;
        }
        return left.id.localeCompare(right.id);
      });
      return candidates.slice(0, query.limit);
    },

    async count(
      collection: string,
      query: VectorCountQuery | undefined,
      ctx: ProcessingContext,
    ): Promise<number> {
      assertFilterSupported(query?.filter);
      const state = getCollection(ctx, collection);
      if (query?.filter === undefined) {
        return state.records.size;
      }
      let total = 0;
      for (const record of state.records.values()) {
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
        [...state.records.values()]
          .filter((record) =>
            query.filter === undefined
              ? true
              : matchesVectorStorageFilter(query.filter, record.metadata),
          )
          .map((record) => record.id),
      );
      const page = pageIds(ids, query.cursor, query.limit);
      const items = page.pageIds.map((id) => {
        const record = state.records.get(id)!;
        return {
          id: record.id,
          vector: [...record.vector],
          metadata: { ...record.metadata },
        };
      });
      return {
        items,
        nextCursor: page.nextCursor,
      };
    },
  };

  return provider;
}
