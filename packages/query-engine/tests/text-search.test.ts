import {
  normalizeEdgeInput,
  normalizeNodeInput,
} from '@caeher/knowledge-graph-graph-model';
import { createInMemoryGraphStorage } from '@caeher/knowledge-graph-storage-memory';
import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { describe, expect, it } from 'vitest';

import {
  createGraphQueryEngine,
  createStorageGraphQuerySource,
  createTextSearchIndex,
} from '../src/index.js';

async function seedSearchGraph(workspace: string) {
  const storage = createInMemoryGraphStorage();
  const ctx = createTestProcessingContext(workspace);
  await storage.upsertNodes(
    [
      normalizeNodeInput({
        id: 'n-analisis',
        type: 'concept',
        label: 'análisis',
        aliases: ['estudio'],
        content: 'Métodos de análisis de grafos',
      }),
      normalizeNodeInput({
        id: 'n-other',
        type: 'document',
        label: 'Introducción',
        properties: { topic: 'redes' },
      }),
      normalizeNodeInput({
        id: 'n-neighbor',
        type: 'concept',
        label: 'centralidad',
      }),
    ],
    ctx,
  );
  await storage.upsertEdges(
    [
      normalizeEdgeInput({
        id: 'e-1',
        source: 'n-analisis',
        target: 'n-neighbor',
        type: 'RELATED_TO',
      }),
    ],
    ctx,
  );
  return { storage, ctx };
}

describe('fluent text search', () => {
  it('buscar analisis encuentra análisis con fragmentos', async () => {
    const workspace = `qe-search-${crypto.randomUUID()}`;
    const { storage, ctx } = await seedSearchGraph(workspace);
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );

    const result = await engine.query().search('analisis').execute();
    expect(result.nodes.map((node) => node.id)).toEqual(['n-analisis']);
    expect(
      result.search?.matches[0]?.snippets.some((snippet) => snippet.start >= 0),
    ).toBe(true);
    const snippet = result.search?.matches[0]?.snippets[0];
    expect(snippet?.text.toLocaleLowerCase('es')).toContain('an');
  });

  it('el índice se mantiene al día con altas, cambios y bajas', async () => {
    const workspace = `qe-search-sync-${crypto.randomUUID()}`;
    const { storage, ctx } = await seedSearchGraph(workspace);
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );

    await storage.upsertNodes(
      [
        normalizeNodeInput({
          id: 'n-new',
          type: 'concept',
          label: 'semántica',
        }),
      ],
      ctx,
    );
    const created = await engine.query().search('semantica').execute();
    expect(created.nodes.map((node) => node.id)).toEqual(['n-new']);

    await storage.upsertNodes(
      [
        normalizeNodeInput({
          id: 'n-new',
          type: 'concept',
          label: 'embeddings',
        }),
      ],
      ctx,
    );
    const updated = await engine.query().search('semantica').execute();
    expect(updated.nodes).toEqual([]);
    const renamed = await engine.query().search('embeddings').execute();
    expect(renamed.nodes.map((node) => node.id)).toEqual(['n-new']);

    await storage.deleteNodes(['n-new'], undefined, ctx);
    const removed = await engine.query().search('embeddings').execute();
    expect(removed.nodes).toEqual([]);
  });

  it('se combina con filtros de tipo, propiedades y vecinos', async () => {
    const workspace = `qe-search-filters-${crypto.randomUUID()}`;
    const { storage, ctx } = await seedSearchGraph(workspace);
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );

    const typed = await engine
      .query()
      .nodes({ type: 'document' })
      .search('introduccion')
      .execute();
    expect(typed.nodes.map((node) => node.id)).toEqual(['n-other']);

    const byProperty = await engine
      .query()
      .where({ topic: 'redes' })
      .search('introduccion')
      .execute();
    expect(byProperty.nodes.map((node) => node.id)).toEqual(['n-other']);

    const withNeighbors = await engine
      .query()
      .search('analisis')
      .neighbors({ depth: 1 })
      .execute();
    expect(withNeighbors.nodes.map((node) => node.id).sort()).toEqual([
      'n-analisis',
      'n-neighbor',
    ]);
  });

  it('admite prefijos y tolerancia a errores para autocompletado', async () => {
    const workspace = `qe-search-fuzzy-${crypto.randomUUID()}`;
    const { storage, ctx } = await seedSearchGraph(workspace);
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );

    const prefix = await engine
      .query()
      .search('anal', { mode: 'prefix' })
      .execute();
    expect(prefix.nodes.map((node) => node.id)).toEqual(['n-analisis']);

    const fuzzy = await engine
      .query()
      .search('analisys', { mode: 'fuzzy' })
      .execute();
    expect(fuzzy.nodes.map((node) => node.id)).toEqual(['n-analisis']);
  });

  it('expone altas y bajas en el índice BM25 propio', () => {
    const index = createTextSearchIndex();
    const node = normalizeNodeInput({
      id: 'solo',
      type: 'concept',
      label: 'análisis',
    });
    index.upsert(node);
    expect(index.search('analisis').map((hit) => hit.nodeId)).toEqual(['solo']);
    index.upsert(
      normalizeNodeInput({ id: 'solo', type: 'concept', label: 'otro' }),
    );
    expect(index.search('analisis')).toEqual([]);
    index.remove('solo');
    expect(index.size).toBe(0);
  });

  it('serializa search en la definición y el plan', () => {
    const workspace = `qe-search-plan-${crypto.randomUUID()}`;
    const storage = createInMemoryGraphStorage();
    const ctx = createTestProcessingContext(workspace);
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );
    const query = engine
      .query()
      .search('analisis', { mode: 'prefix' })
      .limit(5);
    expect(query.definition.search).toMatchObject({
      text: 'analisis',
      mode: 'prefix',
    });
    expect(
      query.explain().plan.steps.some((step) => step.id === 'text-search'),
    ).toBe(true);
  });
});
