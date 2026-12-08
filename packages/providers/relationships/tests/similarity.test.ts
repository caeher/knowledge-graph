import {
  vectorSimilarityScore,
  type ProcessingContext,
  type VectorCollectionSpec,
  type VectorMatch,
  type VectorQuery,
  type VectorRecord,
  type VectorStorageProvider,
  type VectorStoredRecord,
} from '@caeher/knowledge-graph-contracts';
import { createInMemoryVectorStorage } from '@caeher/knowledge-graph-storage-memory';
import { describe, expect, it, vi } from 'vitest';

import { createSemanticSimilarityRelationshipProvider } from '../src/index.js';

const ctx: ProcessingContext = {
  signal: new AbortController().signal,
  workspace: { root: 'vault' },
  executionId: 'exec-similarity',
  logger: {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  },
};

const SPACE = {
  model: 'unit-test-encoder',
  dimensions: 2,
  metric: 'cosine' as const,
  normalization: 'none' as const,
};

const COLLECTION = 'chunks';

const RECORDS: readonly VectorRecord[] = [
  { id: 'a1', vector: [1, 0], metadata: { documentId: 'doc-a' } },
  { id: 'a2', vector: [0.95, 0.05], metadata: { documentId: 'doc-a' } },
  { id: 'b1', vector: [0.97, 0.04], metadata: { documentId: 'doc-b' } },
  { id: 'b2', vector: [0.9, 0.1], metadata: { documentId: 'doc-b' } },
  { id: 'c1', vector: [0, 1], metadata: { documentId: 'doc-c' } },
  { id: 'c2', vector: [0.05, 0.95], metadata: { documentId: 'doc-c' } },
];

async function seed(storage: VectorStorageProvider): Promise<void> {
  await storage.ensureCollection({ name: COLLECTION, vectorSpace: SPACE }, ctx);
  await storage.upsert(COLLECTION, RECORDS, ctx);
}

function chunkInput(documentId: string, chunkId: string) {
  return {
    documentId,
    chunkId,
    text: chunkId,
    chunkRange: { start: 0, end: chunkId.length },
  };
}

/** Otro motor de búsqueda exacta: fuerza bruta sobre un Map, distinto al in-memory. */
function createBruteForceExactSearch(): VectorStorageProvider {
  const collections = new Map<
    string,
    { spec: VectorCollectionSpec; records: Map<string, VectorStoredRecord> }
  >();

  const getCollection = (name: string) => {
    const collection = collections.get(name);
    if (collection === undefined) {
      throw new Error(`missing collection ${name}`);
    }
    return collection;
  };

  return {
    name: 'brute-force-exact',
    version: '1.0.0',
    kind: 'vector-storage',
    execution: 'local',
    capabilities: ['exact-search', 'pre-filter'],
    vectorStorageLimits: {
      supportedMetrics: ['cosine', 'dot', 'euclidean'],
      supportedFilterOperators: ['eq', 'ne'],
    },
    async ensureCollection(spec) {
      collections.set(spec.name, { spec, records: new Map() });
    },
    async listCollections() {
      return [...collections.values()].map((item) => item.spec);
    },
    async dropCollection(name) {
      collections.delete(name);
    },
    async upsert(name, records) {
      const collection = getCollection(name);
      for (const record of records) {
        collection.records.set(record.id, {
          id: record.id,
          vector: [...record.vector],
          metadata: { ...(record.metadata ?? {}) },
        });
      }
    },
    async get(name, ids) {
      const collection = getCollection(name);
      return ids.map((id) => collection.records.get(id));
    },
    async delete() {},
    async deleteByFilter() {},
    async query(name, query: VectorQuery): Promise<readonly VectorMatch[]> {
      const collection = getCollection(name);
      const scored: VectorMatch[] = [];
      for (const record of collection.records.values()) {
        if (
          query.filter?.op === 'ne' &&
          record.metadata[query.filter.field.path] === query.filter.value
        ) {
          continue;
        }
        const score = vectorSimilarityScore(
          collection.spec.vectorSpace.metric,
          query.vector,
          record.vector,
        );
        if (query.minScore !== undefined && score < query.minScore) {
          continue;
        }
        scored.push({
          id: record.id,
          score,
          metadata: record.metadata,
        });
      }
      return scored
        .sort((left, right) => right.score - left.score)
        .slice(0, query.limit);
    },
    async count() {
      return 0;
    },
    async list() {
      return { items: [] };
    },
  };
}

describe('semantic similarity relationships', () => {
  it('uses K-NN queries instead of comparing every pair', async () => {
    const storage = createInMemoryVectorStorage();
    await seed(storage);
    const query = vi.spyOn(storage, 'query');
    const provider = createSemanticSimilarityRelationshipProvider({
      vectorStorage: storage,
      collection: COLLECTION,
      k: 2,
      minScore: 0.2,
      model: SPACE.model,
    });

    const result = await provider.extract(chunkInput('doc-a', 'a1'), ctx);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[1]?.limit).toBe(3);
    expect(result.mentions.every((item) => item.type === 'SIMILAR_TO')).toBe(
      true,
    );
    expect(result.mentions.every((item) => item.directed === false)).toBe(true);
    expect(
      result.mentions.some(
        (item) => item.target === 'doc-c' || item.source === 'doc-c',
      ),
    ).toBe(false);
    expect(
      result.mentions.some(
        (item) =>
          (item.source === 'doc-a' && item.target === 'doc-b') ||
          (item.source === 'doc-b' && item.target === 'doc-a'),
      ),
    ).toBe(true);
    expect(result.mentions[0]?.model).toBe(SPACE.model);
    expect(result.mentions[0]?.relatedChunkId).toBeDefined();
  });

  it('produces equivalent relations with two exact-search engines', async () => {
    const memory = createInMemoryVectorStorage();
    const brute = createBruteForceExactSearch();
    await seed(memory);
    await seed(brute);

    const left = createSemanticSimilarityRelationshipProvider({
      vectorStorage: memory,
      collection: COLLECTION,
      k: 2,
      minScore: 0.3,
      model: SPACE.model,
    });
    const right = createSemanticSimilarityRelationshipProvider({
      vectorStorage: brute,
      collection: COLLECTION,
      k: 2,
      minScore: 0.3,
      model: SPACE.model,
    });

    const pairsOf = async (provider: typeof left) => {
      const mentions = [];
      for (const record of RECORDS) {
        const documentId = String(record.metadata?.['documentId']);
        const extracted = await provider.extract(
          chunkInput(documentId, record.id),
          ctx,
        );
        mentions.push(...extracted.mentions);
      }
      return [
        ...new Set(
          mentions.map((item) => `${item.source}|${item.target}|${item.type}`),
        ),
      ].sort();
    };

    expect(await pairsOf(left)).toEqual(await pairsOf(right));
  });

  it('limits refresh work to the changed item and its K neighbors when mutual', async () => {
    const storage = createInMemoryVectorStorage();
    await seed(storage);
    const query = vi.spyOn(storage, 'query');
    const provider = createSemanticSimilarityRelationshipProvider({
      vectorStorage: storage,
      collection: COLLECTION,
      k: 2,
      mutual: true,
      model: SPACE.model,
    });

    query.mockClear();
    await provider.extract(chunkInput('doc-a', 'a1'), ctx);
    const calls = query.mock.calls.length;
    expect(calls).toBeLessThanOrEqual(1 + 2);
    expect(calls).toBeLessThan(RECORDS.length);
    for (const call of query.mock.calls) {
      expect(call[1]?.limit).toBeLessThanOrEqual(3);
    }
  });
});
