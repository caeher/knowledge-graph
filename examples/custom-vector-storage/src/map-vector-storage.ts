import {
  assertNotCancelled,
  assertVectorCollectionSpacesCompatible,
  assertVectorDimensions,
  assertVectorStorageFilterSupported,
  compareIds,
  KnowledgeGraphConfigurationError,
  matchesVectorStorageFilter,
  vectorSimilarityScore,
  type ProcessingContext,
  type VectorCollectionVectorSpace,
  type VectorFilter,
  type VectorStorageProvider,
  type VectorStoredRecord,
} from '@caeher/knowledge-graph-contracts';

interface Collection {
  readonly space: VectorCollectionVectorSpace;
  readonly records: Map<string, VectorStoredRecord>;
}

function normalize(
  { normalization }: VectorCollectionVectorSpace,
  vector: readonly number[],
): readonly number[] {
  const length = Math.hypot(...vector);
  return normalization === 'none' || length === 0
    ? [...vector]
    : vector.map((value) => value / length);
}

/** Almacenamiento vectorial propio: un `Map` por colección y búsqueda exacta. */
export function createMapVectorStorage(): VectorStorageProvider {
  const workspaces = new Map<string, Map<string, Collection>>();

  const collectionsOf = (ctx: ProcessingContext): Map<string, Collection> => {
    assertNotCancelled(ctx);
    const { root } = ctx.workspace;
    const collections = workspaces.get(root) ?? new Map<string, Collection>();
    workspaces.set(root, collections);
    return collections;
  };
  const open = (name: string, ctx: ProcessingContext): Collection => {
    const collection = collectionsOf(ctx).get(name);
    if (collection === undefined) {
      throw new KnowledgeGraphConfigurationError(
        `Vector collection "${name}" does not exist.`,
      );
    }
    return collection;
  };
  const select = (
    { records }: Collection,
    filter: VectorFilter | undefined,
  ): VectorStoredRecord[] => {
    assertVectorStorageFilterSupported(storage, filter);
    return [...records.values()].filter(
      ({ metadata }) =>
        filter === undefined || matchesVectorStorageFilter(filter, metadata),
    );
  };

  const storage: VectorStorageProvider = {
    name: 'map-vectors',
    version: '1.0.0',
    kind: 'vector-storage',
    execution: 'local',
    capabilities: ['exact-search', 'pre-filter', 'strong-consistency'],
    vectorStorageLimits: {
      supportedMetrics: ['cosine', 'dot', 'euclidean'],
      supportedFilterOperators: [
        'eq',
        'ne',
        'in',
        'gt',
        'gte',
        'lt',
        'lte',
        'exists',
      ],
    },

    async ensureCollection({ name, vectorSpace }, ctx) {
      const collections = collectionsOf(ctx);
      const existing = collections.get(name);
      if (existing === undefined) {
        collections.set(name, { space: vectorSpace, records: new Map() });
      } else {
        assertVectorCollectionSpacesCompatible(
          name,
          existing.space,
          vectorSpace,
        );
      }
    },

    async dropCollection(name, ctx) {
      collectionsOf(ctx).delete(name);
    },

    async upsert(name, records, ctx) {
      const collection = open(name, ctx);
      // Se comprueba todo antes de escribir: un lote inválido no deja nada a medias.
      for (const [index, { vector }] of records.entries()) {
        assertVectorDimensions(
          collection.space.dimensions,
          vector,
          `records[${String(index)}].vector`,
        );
      }
      for (const { id, vector, metadata } of records) {
        collection.records.set(id, {
          id,
          vector: normalize(collection.space, vector),
          metadata: structuredClone(metadata ?? {}),
        });
      }
    },

    async get(name, ids, ctx) {
      const { records } = open(name, ctx);
      return ids.map((id) => structuredClone(records.get(id)));
    },

    async delete(name, ids, ctx) {
      const { records } = open(name, ctx);
      for (const id of ids) {
        records.delete(id);
      }
    },

    async deleteByFilter(name, filter, ctx) {
      const collection = open(name, ctx);
      for (const { id } of select(collection, filter)) {
        collection.records.delete(id);
      }
    },

    async query(name, query, ctx) {
      const collection = open(name, ctx);
      const { dimensions, metric } = collection.space;
      assertVectorDimensions(dimensions, query.vector, 'query.vector');
      const target = normalize(collection.space, query.vector);
      return select(collection, query.filter)
        .map(({ id, vector, metadata }) => ({
          id,
          score: vectorSimilarityScore(metric, target, vector),
          metadata: structuredClone(metadata),
          ...(query.includeVectors === true ? { vector: [...vector] } : {}),
        }))
        .filter(({ score }) => score >= (query.minScore ?? -Infinity))
        .sort((a, b) => b.score - a.score || compareIds(a.id, b.id))
        .slice(0, query.limit);
    },

    async count(name, query, ctx) {
      return select(open(name, ctx), query?.filter).length;
    },

    async list(name, { filter, cursor, limit }, ctx) {
      const rest = select(open(name, ctx), filter)
        .filter(({ id }) => cursor === undefined || compareIds(id, cursor) > 0)
        .sort((a, b) => compareIds(a.id, b.id));
      const items = rest.slice(0, limit);
      return {
        items: structuredClone(items),
        nextCursor: rest.length > limit ? items.at(-1)?.id : undefined,
      };
    },
  };
  return storage;
}
