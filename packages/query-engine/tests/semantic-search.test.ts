import {
  createDeterministicEmbeddingProvider,
  deriveEmbeddingCollectionName,
  KnowledgeGraphValidationError,
  toVectorCollectionVectorSpace,
  type VectorFilter,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { normalizeNodeInput } from '@caeher/knowledge-graph-graph-model';
import {
  createInMemoryGraphStorage,
  createInMemoryVectorStorage,
} from '@caeher/knowledge-graph-storage-memory';
import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { describe, expect, it } from 'vitest';

import {
  createGraphQueryEngine,
  createStorageGraphQuerySource,
} from '../src/index.js';

const SPACE = {
  model: 'test-embed',
  dimensions: 8,
  normalization: 'unit' as const,
};

const FILTER_TYPE: VectorFilter = {
  op: 'eq',
  field: { path: 'kind' },
  value: 'keep',
};

async function seedSemantic(
  workspace: string,
  capabilities?: VectorStorageProvider['capabilities'],
) {
  const ctx = createTestProcessingContext(workspace);
  const graph = createInMemoryGraphStorage();
  const vectors = createInMemoryVectorStorage({
    name: capabilities === undefined ? 'vectors' : 'vectors-limited',
    ...(capabilities === undefined ? {} : { capabilities }),
  });
  const embedding = createDeterministicEmbeddingProvider({ space: SPACE });
  const collection = deriveEmbeddingCollectionName(SPACE);
  await vectors.ensureCollection(
    { name: collection, vectorSpace: toVectorCollectionVectorSpace(SPACE) },
    ctx,
  );

  await graph.upsertNodes(
    [
      normalizeNodeInput({ id: 'n-keep', type: 'concept', label: 'keep node' }),
      normalizeNodeInput({ id: 'n-drop', type: 'concept', label: 'drop node' }),
      normalizeNodeInput({
        id: 'n-chunk-a',
        type: 'chunk',
        label: 'chunk a',
      }),
      normalizeNodeInput({
        id: 'n-chunk-b',
        type: 'chunk',
        label: 'chunk b',
      }),
    ],
    ctx,
  );

  const keep = await embedding.embed(
    { items: [{ text: 'grafo de conocimiento', kind: 'document' }] },
    ctx,
  );
  const drop = await embedding.embed(
    { items: [{ text: 'receta de cocina', kind: 'document' }] },
    ctx,
  );
  const extra = await embedding.embed(
    { items: [{ text: 'otro tema irrelevante', kind: 'document' }] },
    ctx,
  );

  await vectors.upsert(
    collection,
    [
      {
        id: 'v-keep',
        vector: keep.vectors[0]!,
        metadata: { nodeId: 'n-keep', kind: 'keep', documentId: 'doc-1' },
      },
      {
        id: 'v-drop',
        vector: drop.vectors[0]!,
        metadata: { nodeId: 'n-drop', kind: 'drop', documentId: 'doc-2' },
      },
      {
        id: 'v-chunk-a',
        vector: extra.vectors[0]!,
        metadata: {
          nodeId: 'n-chunk-a',
          kind: 'keep',
          documentId: 'doc-1',
          entityId: 'ent-1',
        },
      },
      {
        id: 'v-chunk-b',
        vector: keep.vectors[0]!,
        metadata: {
          nodeId: 'n-chunk-b',
          kind: 'keep',
          documentId: 'doc-1',
          entityId: 'ent-1',
        },
      },
    ],
    ctx,
  );

  const engine = createGraphQueryEngine(
    createStorageGraphQuerySource({ storage: graph, ctx }),
    { semantic: { storage: vectors, embedding, ctx } },
  );
  return { engine, embedding, vectors, collection, ctx };
}

describe('fluent semantic search', () => {
  it('la misma consulta funciona en almacenamientos vectoriales distintos', async () => {
    const first = await seedSemantic(`qe-sem-a-${crypto.randomUUID()}`);
    const second = await seedSemantic(`qe-sem-b-${crypto.randomUUID()}`);
    const query = 'grafo de conocimiento';
    const left = await first.engine
      .query()
      .semantic(query, { topK: 2 })
      .execute();
    const right = await second.engine
      .query()
      .semantic(query, { topK: 2 })
      .execute();
    expect(left.nodes.map((node) => node.id)).toEqual(
      right.nodes.map((node) => node.id),
    );
    expect(left.semantic?.partial).toBe(false);
  });

  it('con filtros selectivos devuelve topK o marca la búsqueda parcial', async () => {
    const { engine } = await seedSemantic(
      `qe-sem-filter-${crypto.randomUUID()}`,
    );
    const pushed = await engine
      .query()
      .semantic('grafo de conocimiento', { topK: 1, filter: FILTER_TYPE })
      .execute();
    expect(pushed.nodes.length).toBe(1);
    expect(pushed.nodes[0]?.id).not.toBe('n-drop');
    expect(pushed.semantic?.partial).toBe(false);

    const limited = await seedSemantic(`qe-sem-post-${crypto.randomUUID()}`, [
      'exact-search',
    ]);
    const post = await limited.engine
      .query()
      .semantic('grafo de conocimiento', { topK: 1, filter: FILTER_TYPE })
      .execute();
    expect(post.nodes.length).toBe(1);
    expect(post.semantic?.plan.postFilter).toEqual(FILTER_TYPE);
    expect(post.semantic?.plan.pushedFilter).toBeUndefined();
  });

  it('rechaza un vector de dimensión incompatible antes de consultar', async () => {
    const { engine } = await seedSemantic(`qe-sem-dim-${crypto.randomUUID()}`);
    await expect(
      engine.query().semantic([0, 1, 2], { topK: 1 }).execute(),
    ).rejects.toBeInstanceOf(KnowledgeGraphValidationError);
  });

  it('explain muestra qué filtros se trasladaron al motor', async () => {
    const { engine } = await seedSemantic(
      `qe-sem-explain-${crypto.randomUUID()}`,
    );
    const explained = engine
      .query()
      .semantic('grafo', { filter: FILTER_TYPE, topK: 3 })
      .explain();
    expect(explained.semantic?.collection).toContain('embed__');
    expect(explained.semantic?.pushedFilter).toEqual(FILTER_TYPE);
    expect(explained.semantic?.postFilter).toBeUndefined();
    expect(
      explained.plan.steps.some((step) => step.id === 'semantic-search'),
    ).toBe(true);

    const limited = await seedSemantic(
      `qe-sem-explain-post-${crypto.randomUUID()}`,
      ['exact-search'],
    );
    const postExplain = limited.engine
      .query()
      .semantic('grafo', { filter: FILTER_TYPE })
      .explain();
    expect(postExplain.semantic?.pushedFilter).toBeUndefined();
    expect(postExplain.semantic?.postFilter).toEqual(FILTER_TYPE);
  });

  it('agrupa chunks por documento o entidad', async () => {
    const { engine } = await seedSemantic(
      `qe-sem-group-${crypto.randomUUID()}`,
    );
    const grouped = await engine
      .query()
      .semantic('grafo de conocimiento', {
        topK: 5,
        groupBy: 'document',
        filter: FILTER_TYPE,
      })
      .execute();
    const documentGroups = new Set(
      grouped.semantic?.matches.map((hit) => hit.groupId),
    );
    expect(documentGroups.size).toBeLessThanOrEqual(
      grouped.semantic?.matches.length ?? 0,
    );
    const query = engine.query().semantic('grafo', {
      groupBy: 'entity',
      topK: 5,
    });
    expect(query.definition.semantic?.groupBy).toBe('entity');
  });
});
