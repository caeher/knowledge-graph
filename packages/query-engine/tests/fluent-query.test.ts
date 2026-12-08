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
} from '../src/index.js';

async function seedAcceptanceGraph(workspace: string): Promise<{
  readonly storage: ReturnType<typeof createInMemoryGraphStorage>;
  readonly ctx: ReturnType<typeof createTestProcessingContext>;
}> {
  const storage = createInMemoryGraphStorage();
  const ctx = createTestProcessingContext(workspace);
  await storage.upsertNodes(
    [
      normalizeNodeInput({
        id: 'c-ml',
        type: 'concept',
        label: 'Machine Learning',
      }),
      normalizeNodeInput({
        id: 'c-dl',
        type: 'concept',
        label: 'Deep Learning',
      }),
      normalizeNodeInput({
        id: 'doc-1',
        type: 'document',
        label: 'Intro paper',
      }),
      normalizeNodeInput({
        id: 'c-other',
        type: 'concept',
        label: 'Other',
      }),
    ],
    ctx,
  );
  await storage.upsertEdges(
    [
      normalizeEdgeInput({
        id: 'e-ml-dl',
        source: 'c-ml',
        target: 'c-dl',
        type: 'RELATED_TO',
        confidence: 0.95,
      }),
      normalizeEdgeInput({
        id: 'e-ml-doc',
        source: 'c-ml',
        target: 'doc-1',
        type: 'MENTIONS',
        confidence: 0.9,
      }),
      normalizeEdgeInput({
        id: 'e-other-doc',
        source: 'c-other',
        target: 'doc-1',
        type: 'MENTIONS',
        confidence: 0.5,
      }),
    ],
    ctx,
  );
  return { storage, ctx };
}

describe('fluent graph query API', () => {
  it('ejecuta el ejemplo de la issue sobre almacenamiento en memoria', async () => {
    const workspace = `qe-fluent-${crypto.randomUUID()}`;
    const { storage, ctx } = await seedAcceptanceGraph(workspace);
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );

    const results = await engine
      .query()
      .nodes({ type: 'concept' })
      .where({ label: 'Machine Learning' })
      .neighbors({ depth: 2 })
      .relationships(['RELATED_TO', 'MENTIONS'])
      .limit(100)
      .execute();

    const ids = results.nodes.map((node) => node.id).sort();
    expect(ids).toContain('c-ml');
    expect(ids).toContain('c-dl');
    expect(ids).toContain('doc-1');
    expect(ids).toContain('c-other');
  });

  it('no modifica la consulta parcial al reutilizarla', () => {
    const workspace = `qe-fluent-clone-${crypto.randomUUID()}`;
    const storage = createInMemoryGraphStorage();
    const ctx = createTestProcessingContext(workspace);
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );

    const base = engine.query().nodes({ type: 'concept' });
    const limited = base.limit(5);
    const filtered = base.where({ label: 'Machine Learning' });

    expect(base.definition.limit).toBeUndefined();
    expect(base.definition.where).toBeUndefined();
    expect(limited.definition.limit).toBe(5);
    expect(filtered.definition.where?.length).toBe(1);
  });

  it('pagina por cursor sin repetir ni omitir nodos estables', async () => {
    const workspace = `qe-fluent-page-${crypto.randomUUID()}`;
    const storage = createInMemoryGraphStorage();
    const ctx = createTestProcessingContext(workspace);
    await storage.upsertNodes(
      ['n-a', 'n-b', 'n-c', 'n-d', 'n-e'].map((id) =>
        normalizeNodeInput({ id, type: 'entity', label: id }),
      ),
      ctx,
    );
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );

    const first = await engine
      .query()
      .nodes({ type: 'entity' })
      .limit(2)
      .execute();
    expect(first.nodes.map((node) => node.id)).toEqual(['n-a', 'n-b']);
    expect(first.nextCursor).toBe('n-b');

    const second = await engine
      .query()
      .nodes({ type: 'entity' })
      .limit(2)
      .after(first.nextCursor ?? '')
      .execute();
    expect(second.nodes.map((node) => node.id)).toEqual(['n-c', 'n-d']);

    const third = await engine
      .query()
      .nodes({ type: 'entity' })
      .limit(2)
      .after(second.nextCursor ?? '')
      .execute();
    expect(third.nodes.map((node) => node.id)).toEqual(['n-e']);
    expect(third.nextCursor).toBeUndefined();

    const allIds = [...first.nodes, ...second.nodes, ...third.nodes].map(
      (node) => node.id,
    );
    expect(new Set(allIds).size).toBe(5);
  });

  it('explain indica ejecución en almacenamiento y en memoria', async () => {
    const workspace = `qe-fluent-explain-${crypto.randomUUID()}`;
    const { storage, ctx } = await seedAcceptanceGraph(workspace);
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );

    const explanation = engine
      .query()
      .nodes({ type: 'concept' })
      .where({ label: 'Machine Learning' })
      .neighbors({ depth: 2 })
      .relationships(['MENTIONS'])
      .limit(10)
      .explain();

    const targets = explanation.plan.steps.map((step) => step.target);
    expect(targets).toContain('storage');
    expect(targets).toContain('memory');
    expect(explanation.plan.definition.limit).toBe(10);
  });

  it('expone first, count y stream', async () => {
    const workspace = `qe-fluent-ops-${crypto.randomUUID()}`;
    const { storage, ctx } = await seedAcceptanceGraph(workspace);
    const engine = createGraphQueryEngine(
      createStorageGraphQuerySource({ storage, ctx }),
    );

    const first = await engine.query().nodes({ type: 'concept' }).first();
    expect(first?.type).toBe('concept');

    const count = await engine.query().nodes({ type: 'concept' }).count();
    expect(count).toBeGreaterThanOrEqual(3);

    const streamed: string[] = [];
    for await (const node of engine
      .query()
      .nodes({ type: 'document' })
      .stream()) {
      streamed.push(node.id);
    }
    expect(streamed).toContain('doc-1');
  });
});
