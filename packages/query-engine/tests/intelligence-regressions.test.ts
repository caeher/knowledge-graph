import {
  deriveEmbeddingCollectionName,
  createDeterministicEmbeddingProvider,
  toVectorCollectionVectorSpace,
  type AnalyticsProvider,
} from '@caeher/knowledge-graph-contracts';
import {
  normalizeCommunityInput,
  normalizeEdgeInput,
  normalizeNodeInput,
  type EdgeInput,
  type NodeInput,
} from '@caeher/knowledge-graph-graph-model';
import {
  createInMemoryGraphStorage,
  createInMemoryVectorStorage,
} from '@caeher/knowledge-graph-storage-memory';
import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { describe, expect, it } from 'vitest';

import {
  createGraphQueryEngine,
  createStorageGraphQuerySource,
  createTextSearchIndex,
  type GraphQueryEngineContext,
} from '../src/index.js';

type Edge = Omit<EdgeInput, 'id' | 'type'> & { readonly type?: string };

async function setup(
  nodes: readonly NodeInput[],
  edges: readonly Edge[] = [],
  context: GraphQueryEngineContext = {},
) {
  const storage = createInMemoryGraphStorage();
  const ctx = createTestProcessingContext(`qe-${crypto.randomUUID()}`);
  await storage.upsertNodes(
    nodes.map((item) => normalizeNodeInput(item)),
    ctx,
  );
  await storage.upsertEdges(
    edges.map((edge) =>
      normalizeEdgeInput({
        type: 'RELATED_TO',
        id: `${edge.source}-${edge.target}`,
        ...edge,
      }),
    ),
    ctx,
  );
  const engine = createGraphQueryEngine(
    createStorageGraphQuerySource({ storage, ctx }),
    context,
  );
  return { storage, ctx, engine };
}

const node = (id: string, extra: Partial<NodeInput> = {}): NodeInput => ({
  id,
  type: 'concept',
  label: id,
  ...extra,
});

const ids = (result: { readonly nodes: readonly { readonly id: string }[] }) =>
  result.nodes.map((item) => item.id);

describe('text search', () => {
  const index = (...nodes: NodeInput[]) => {
    const created = createTextSearchIndex();
    for (const item of nodes) {
      created.upsert(normalizeNodeInput(item));
    }
    return created;
  };

  it('treats decomposed accents as part of the word', () => {
    const label = 'análisis'.normalize('NFD');
    const [hit] = index(node('a', { label })).search('análisis');
    expect(hit?.snippets[0]?.text).toBe(label);
  });

  it('does not turn short words into other words', () => {
    const found = index(
      node('a', { label: 'red' }),
      node('b', { label: 'ser' }),
      node('c', { label: 'sed' }),
    ).search('red');
    expect(found.map((hit) => hit.nodeId)).toEqual(['a']);
  });

  it('autocompletes words spread over several fields', () => {
    const created = index(
      node('a', { label: 'Ada', content: 'matemática inglesa' }),
      node('b', { label: 'Ada' }),
    );
    expect(
      created.search('ada mate', { mode: 'prefix' }).map((hit) => hit.nodeId),
    ).toEqual(['a']);
  });

  it('omits snippets of fields that do not take part', () => {
    const [hit] = index(
      node('a', { label: 'grafo', content: 'un grafo' }),
    ).search('grafo', { fields: { content: 0 } });
    expect(hit?.snippets.map((snippet) => snippet.field)).toEqual(['label']);
  });

  it('folds nodes and query with the requested locale', async () => {
    const { engine } = await setup([node('a', { label: 'ILIK' })]);
    const result = await engine
      .query()
      .search('ılık', { locale: 'tr' })
      .execute();
    expect(ids(result)).toEqual(['a']);
  });
});

describe('semantic search', () => {
  const space = {
    model: 'm',
    dimensions: 2,
    normalization: 'none' as const,
  };

  async function semanticSetup(count: number) {
    const vectors = createInMemoryVectorStorage();
    const embedding = createDeterministicEmbeddingProvider({ space });
    const collection = deriveEmbeddingCollectionName(space);
    const graph = await setup(
      Array.from({ length: count }, (_, i) =>
        node(`n${String(i)}`, { type: i >= count - 2 ? 'rare' : 'common' }),
      ),
    );
    await vectors.ensureCollection(
      { name: collection, vectorSpace: toVectorCollectionVectorSpace(space) },
      graph.ctx,
    );
    await vectors.upsert(
      collection,
      Array.from({ length: count }, (_, i) => ({
        id: `v${String(i)}`,
        vector: [1, i / count],
        metadata: { nodeId: `n${String(i)}` },
      })),
      graph.ctx,
    );
    const query = (withEmbedding = true) =>
      createGraphQueryEngine(
        createStorageGraphQuerySource({
          storage: graph.storage,
          ctx: graph.ctx,
        }),
        {
          semantic: {
            storage: vectors,
            ctx: graph.ctx,
            ...(withEmbedding ? { embedding } : { collection }),
          },
        },
      ).query();
    return { ...graph, vectors, collection, query };
  }

  it('widens candidates until node filters fill topK', async () => {
    const { query } = await semanticSetup(100);
    const result = await query()
      .nodes({ type: 'rare' })
      .semantic([1, 0], { topK: 2 })
      .execute();
    expect(ids(result)).toEqual(['n98', 'n99']);
    expect(result.semantic?.partial).toBe(false);
  });

  it('reports a partial search when the candidate cap is reached', async () => {
    const { query } = await semanticSetup(1500);
    const result = await query()
      .nodes({ type: 'rare' })
      .semantic([1, 0], { topK: 2 })
      .execute();
    expect(result.nodes).toEqual([]);
    expect(result.semantic?.partial).toBe(true);
  });

  it('counts once a node with several vectors', async () => {
    const { query, vectors, collection, ctx } = await semanticSetup(3);
    await vectors.upsert(
      collection,
      [{ id: 'extra', vector: [1, 0], metadata: { nodeId: 'n0' } }],
      ctx,
    );
    const result = await query().semantic([1, 0], { topK: 2 }).execute();
    expect(ids(result)).toEqual(['n0', 'n1']);
  });

  it('accepts a vector and an explicit collection without embeddings', async () => {
    const { query } = await semanticSetup(3);
    const result = await query(false).semantic([1, 0], { topK: 1 }).execute();
    expect(ids(result)).toEqual(['n0']);
    await expect(
      query(false).semantic([1, 0, 0], { topK: 1 }).execute(),
    ).rejects.toThrow();
  });
});

describe('advanced queries', () => {
  it('keeps confirmed elements that also have inferred evidence', async () => {
    const { engine } = await setup([
      node('both', {
        provenance: [{ origin: 'explicit' }, { origin: 'semantic' }],
      }),
      node('llm', { provenance: [{ origin: 'extracted', method: 'llm' }] }),
    ]);
    expect(ids(await engine.query().verified().execute())).toEqual(['both']);
  });

  it('requires one evidence to meet every condition', async () => {
    const { engine } = await setup([
      node('a', {
        provenance: [
          { origin: 'extracted', provider: 'x', documentId: '1' },
          { origin: 'extracted', provider: 'y', documentId: '2' },
        ],
      }),
    ]);
    const query = engine.query();
    expect(
      ids(await query.evidence({ provider: 'x', documentId: '2' }).execute()),
    ).toEqual([]);
  });

  it('returns a path in order and avoids rejected relationships', async () => {
    const { engine } = await setup(
      [node('z'), node('m'), node('a'), node('b')],
      [
        { source: 'z', target: 'a', confidence: 0.1 },
        { source: 'z', target: 'm', confidence: 0.9 },
        { source: 'm', target: 'b', confidence: 0.9 },
        { source: 'b', target: 'a', confidence: 0.9 },
      ],
    );
    const query = engine.query().path({ from: 'z', to: 'a' });
    expect(ids(await query.execute())).toEqual(['z', 'a']);
    const strict = query.minConfidence(0.5);
    expect(ids(await strict.execute())).toEqual(['z', 'm', 'b', 'a']);
    const first = await strict.limit(2).execute();
    expect(ids(await strict.after(first.nextCursor!).execute())).toEqual([
      'b',
      'a',
    ]);
  });

  it('applies thresholds, limit and membership to a subgraph', async () => {
    const { engine, storage, ctx } = await setup(
      [node('a'), node('b'), node('c')],
      [
        { source: 'a', target: 'b', confidence: 0.2 },
        { source: 'b', target: 'a', confidence: 0.9 },
      ],
    );
    await storage.upsertCommunities(
      [normalizeCommunityInput({ id: 'k', memberNodeIds: ['a', 'b', 'c'] })],
      ctx,
    );
    const snapshot = await engine
      .query()
      .community('k')
      .relationships([])
      .minConfidence(0.5)
      .limit(2)
      .asSubgraph();
    expect(ids(snapshot)).toEqual(['a', 'b']);
    expect(snapshot.edges.map((edge) => edge.id)).toEqual(['b-a']);
    expect(snapshot.communities[0]?.memberNodeIds).toEqual(['a', 'b']);
  });

  it('measures centrality on the whole graph without adding edges', async () => {
    const ctx = createTestProcessingContext('analytics');
    const seen: number[] = [];
    const analytics: AnalyticsProvider = {
      name: 'a',
      version: '1',
      kind: 'analytics',
      capabilities: ['degree'],
      execution: 'local',
      run: (input) => {
        seen.push(input.nodes.length, input.edges.length);
        return Promise.resolve({
          graphFingerprint: 'f',
          nodeAnnotations: input.nodes.map((item) => ({
            nodeId: item.id,
            metric: 'degree' as const,
            value: input.edges.filter((edge) => edge.source === item.id).length,
            algorithmVersion: '1',
            parameters: {},
            graphFingerprint: 'f',
          })),
          edgeAnnotations: [],
          globalAnnotations: [],
        });
      },
    };
    const { engine } = await setup(
      [node('a'), node('b'), node('x', { type: 'other' })],
      [
        { source: 'b', target: 'x' },
        { source: 'a', target: 'b' },
        { source: 'b', target: 'a' },
      ],
      { analytics, analyticsCtx: ctx },
    );
    const result = await engine
      .query()
      .nodes({ type: 'concept' })
      .orderBy({ field: { metric: 'degree' }, direction: 'desc' })
      .execute();
    expect(seen).toEqual([3, 3]);
    expect(ids(result)).toEqual(['b', 'a']);
    expect(result.edges).toEqual([]);
  });
});
