import {
  createDeterministicEmbeddingProvider,
  KnowledgeGraphUnsupportedCapabilityError,
  KnowledgeGraphValidationError,
  type GraphExportBody,
  type GraphStorageProvider,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { createInMemoryGraphStorage } from '@caeher/knowledge-graph-storage-memory';
import { createGraphTypeRegistry } from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it, vi } from 'vitest';

import { createKnowledgeGraph, type KnowledgeGraph } from '../src/index.js';
import {
  indexVectorItems,
  reindexVectorItems,
  resolveVectorSearchCollection,
} from '../src/vectors/vector-index-service.js';
import { createProviderExecutor } from '../src/index.js';

const node = (id: string) => ({ id, label: id.toUpperCase(), type: 'entity' });

async function readBody(body: GraphExportBody): Promise<string> {
  if (typeof body === 'string') {
    return body;
  }
  let text = '';
  for await (const chunk of body) {
    text += chunk;
  }
  return text;
}

async function addVectors(graph: KnowledgeGraph, ids: readonly string[]) {
  const vectors = graph.requireProvider(
    'vector-storage',
  ) as VectorStorageProvider;
  const ctx = graph.createProcessingContext();
  await vectors.ensureCollection(
    {
      name: 'nodes',
      vectorSpace: {
        model: 'real-model',
        dimensions: 2,
        metric: 'dot',
        normalization: 'none',
      },
    },
    ctx,
  );
  await vectors.upsert(
    'nodes',
    ids.map((id) => ({ id, vector: [1, 2], metadata: { id } })),
    ctx,
  );
  return { vectors, ctx };
}

describe('construcción manual', () => {
  it('deriva el id con la dirección declarada por el tipo', async () => {
    const graph = createKnowledgeGraph({
      types: createGraphTypeRegistry().registerEdgeType({
        type: 'SIBLING',
        directed: false,
      }),
    });
    await graph.nodes.addMany([node('a'), node('b')]);
    const edge = await graph.edges.add({
      source: 'a',
      target: 'b',
      type: 'SIBLING',
    });
    expect(edge.directed).toBe(false);
    await expect(
      graph.edges.add({ source: 'b', target: 'a', type: 'SIBLING' }),
    ).rejects.toThrow(/already exists/);
  });

  it('conserva createdAt y devuelve lo mismo que almacena', async () => {
    const graph = createKnowledgeGraph();
    const createdAt = '2020-01-01T00:00:00.000Z';
    await graph.nodes.add({ ...node('a'), createdAt });
    const replaced = await graph.nodes.upsert({ ...node('a'), label: 'Nuevo' });
    expect(replaced.createdAt).toBe(createdAt);
    const updated = await graph.nodes.update('a', { weight: 3 });
    expect(updated.updatedAt > createdAt).toBe(true);
    expect(updated.label).toBe('Nuevo');
    expect(await graph.nodes.get('a')).toEqual(updated);
  });

  it('addMany no escribe nada si un elemento es inválido', async () => {
    const graph = createKnowledgeGraph();
    const created = vi.fn();
    graph.events.on('node:created', created);
    await expect(
      graph.nodes.addMany([node('a'), { ...node('b'), weight: Number.NaN }]),
    ).rejects.toThrow(KnowledgeGraphValidationError);
    await expect(graph.nodes.addMany([node('a'), node('a')])).rejects.toThrow(
      /repeated/,
    );
    expect(await graph.nodes.has('a')).toBe(false);
    expect(created).not.toHaveBeenCalled();
  });

  it('aplica maxPropertyLength también a propiedades anidadas', async () => {
    const graph = createKnowledgeGraph({ limits: { maxPropertyLength: 5 } });
    await expect(
      graph.nodes.add({ ...node('a'), properties: { x: { y: '123456' } } }),
    ).rejects.toMatchObject({ issues: [{ path: 'properties.x.y' }] });
  });

  it('emite relationship:removed en cascada sin exigir colección vectorial', async () => {
    const graph = createKnowledgeGraph();
    const removed = vi.fn();
    graph.events.on('relationship:removed', removed);
    await graph.nodes.addMany([node('a'), node('b')]);
    await graph.edges.add({ source: 'a', target: 'b', type: 'X' });
    expect(await graph.nodes.remove('a')).toBe(true);
    expect(removed).toHaveBeenCalledTimes(1);
  });
});

describe('transacciones', () => {
  it('una transacción anidada no adelanta eventos de la externa', async () => {
    const graph = createKnowledgeGraph();
    const created = vi.fn();
    graph.events.on('node:created', created);
    await expect(
      graph.transaction(async (outer) => {
        await outer.nodes.add(node('a'));
        await outer.transaction(async (inner) => {
          await inner.nodes.add(node('b'));
        });
        expect(created).not.toHaveBeenCalled();
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(created).not.toHaveBeenCalled();
    expect(await graph.nodes.has('b')).toBe(false);
  });

  it('un rollback interno conserva los eventos externos', async () => {
    const graph = createKnowledgeGraph();
    const ids: string[] = [];
    graph.events.on('node:created', (event) => {
      ids.push(event.node.id);
    });
    await graph.transaction(async (outer) => {
      await outer.nodes.add(node('a'));
      await outer
        .transaction(async (inner) => {
          await inner.nodes.add(node('b'));
          throw new Error('inner');
        })
        .catch(() => undefined);
    });
    expect(ids).toEqual(['a']);
    expect(await graph.nodes.has('b')).toBe(false);
  });

  it('conserva los vectores si la transacción se revierte', async () => {
    const graph = createKnowledgeGraph();
    await graph.nodes.add(node('a'));
    const { vectors, ctx } = await addVectors(graph, ['a']);
    await expect(
      graph.transaction(async (tx) => {
        await tx.nodes.remove('a');
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect((await vectors.get('nodes', ['a'], ctx))[0]).toBeDefined();
    await graph.transaction(async (tx) => {
      await tx.nodes.remove('a');
    });
    expect((await vectors.get('nodes', ['a'], ctx))[0]).toBeUndefined();
  });

  it('rechaza transacciones si el motor no las admite', async () => {
    const graph = createKnowledgeGraph({
      providers: { storage: createInMemoryGraphStorage({ capabilities: [] }) },
    });
    const run = vi.fn(async () => undefined);
    await expect(graph.transaction(run)).rejects.toThrow(
      KnowledgeGraphUnsupportedCapabilityError,
    );
    expect(run).not.toHaveBeenCalled();
  });
});

describe('valores predeterminados', () => {
  it('ofrecen recorrido, búsqueda de texto y paginación reales', async () => {
    const graph = createKnowledgeGraph();
    await graph.nodes.addMany(['a', 'B', 'c', 'D'].map(node));
    const storage = graph.requireProvider(
      'graph-storage',
    ) as GraphStorageProvider;
    const ctx = graph.createProcessingContext();
    const seen: string[] = [];
    for await (const item of storage.iterateNodes({ limit: 1 }, ctx)) {
      seen.push(item.id);
    }
    expect(seen).toEqual(['B', 'D', 'a', 'c']);
    const found = await storage.searchText({ query: 'b', limit: 5 }, ctx);
    expect(found.items.map((item) => item.id)).toEqual(['B']);
  });

  it('initialize() simultáneo espera a que el grafo esté listo', async () => {
    const graph = createKnowledgeGraph();
    const first = graph.initialize();
    await graph.initialize();
    expect(graph.lifecycle).toBe('ready');
    await first;
  });
});

describe('snapshots', () => {
  it.each(['json', 'jsonl'] as const)(
    'conserva metadatos, métricas, vectores y su espacio en %s',
    async (format) => {
      const graph = createKnowledgeGraph();
      await graph.nodes.addMany([node('a'), node('b')]);
      await addVectors(graph, ['a', 'b']);
      const storage = graph.requireProvider(
        'graph-storage',
      ) as GraphStorageProvider;
      await storage.upsertGraphMetadata(
        { title: 'Título', properties: { k: 1 } },
        graph.createProcessingContext(),
      );
      const exported = await graph.export({
        format,
        include: { metrics: true, vectors: true },
      });
      const body = await readBody(exported.body);
      expect(body).toContain('nodeCount');

      const target = createKnowledgeGraph();
      // Sin indicar formato y con cortes arbitrarios entre fragmentos.
      await target.import(body);
      const snapshot = await target.snapshot();
      expect(snapshot).toEqual(await graph.snapshot());
      const vectors = target.requireProvider(
        'vector-storage',
      ) as VectorStorageProvider;
      const ctx = target.createProcessingContext();
      expect(await vectors.count('nodes', undefined, ctx)).toBe(2);
      expect((await vectors.listCollections?.(ctx))?.[0]?.vectorSpace).toEqual({
        model: 'real-model',
        dimensions: 2,
        metric: 'dot',
        normalization: 'none',
      });
    },
  );

  it('lee JSONL en fragmentos arbitrarios y detecta truncados', async () => {
    const graph = createKnowledgeGraph();
    await graph.nodes.addMany([node('a'), node('b')]);
    const body = await readBody((await graph.export({ format: 'jsonl' })).body);
    async function* chunks() {
      for (let index = 0; index < body.length; index += 7) {
        yield body.slice(index, index + 7);
      }
    }
    const target = createKnowledgeGraph();
    await target.import(chunks(), { format: 'jsonl' });
    expect((await target.snapshot()).nodes).toHaveLength(2);

    const truncated = body.trimEnd().split('\n').slice(0, -1).join('\n');
    await expect(target.import(truncated)).rejects.toThrow(
      KnowledgeGraphValidationError,
    );
  });

  it('replace es atómico y elimina lo que no está en el archivo', async () => {
    const source = createKnowledgeGraph();
    await source.nodes.add(node('new'));
    const body = await readBody((await source.export()).body);

    const storage = createInMemoryGraphStorage();
    const graph = createKnowledgeGraph({ providers: { storage } });
    await graph.nodes.add(node('old'));
    const upsertMetadata = vi
      .spyOn(storage, 'upsertGraphMetadata')
      .mockRejectedValueOnce(new Error('disk'));
    await expect(graph.import(body, { mode: 'replace' })).rejects.toThrow(
      'disk',
    );
    expect(await graph.nodes.has('old')).toBe(true);
    expect(await graph.nodes.has('new')).toBe(false);
    upsertMetadata.mockRestore();

    await graph.import(body, { mode: 'replace' });
    expect(await graph.nodes.has('old')).toBe(false);
    expect(await graph.nodes.has('new')).toBe(true);
  });

  it('fail-on-conflict ignora el orden de las claves', async () => {
    const graph = createKnowledgeGraph();
    const at = '2020-01-01T00:00:00.000Z';
    await graph.nodes.add({
      ...node('a'),
      createdAt: at,
      properties: { x: 1, y: 2 },
    });
    const body = (await readBody((await graph.export()).body)).replace(
      '"x":1,"y":2',
      '"y":2,"x":1',
    );
    await graph.import(body, { mode: 'fail-on-conflict' });
    await expect(
      graph.import(body.replace('"y":2', '"y":3'), {
        mode: 'fail-on-conflict',
      }),
    ).rejects.toThrow(/Import conflict/);
  });

  it('rechaza entidades malformadas indicando la ruta', async () => {
    const graph = createKnowledgeGraph();
    await expect(
      graph.import(
        JSON.stringify({ fileVersion: 1, payload: { nodes: [{ id: 1 }] } }),
      ),
    ).rejects.toMatchObject({
      issues: expect.arrayContaining([
        expect.objectContaining({ path: 'payload.nodes[0].id' }),
      ]),
    });
  });
});

describe('índice vectorial', () => {
  it('solo una reindexación completa cambia la colección activa', async () => {
    const embedding = (model: string) =>
      createDeterministicEmbeddingProvider({
        name: 'demo',
        space: { model, dimensions: 4, normalization: 'l2' },
      });
    const graph = createKnowledgeGraph({
      providers: { embedding: embedding('a') },
    });
    const deps = {
      registry: graph.providers,
      executor: createProviderExecutor(),
      limits: graph.limits,
    };
    const ctx = graph.createProcessingContext();
    const item = (id: string) => ({ id, text: id, nodeKind: 'chunk' as const });
    await indexVectorItems(deps, [item('1')], ctx);
    const active = await resolveVectorSearchCollection(deps, ctx);

    graph.providers.replace('embedding', 'demo', {
      kind: 'embedding',
      name: 'demo',
      provider: embedding('b'),
    });
    await indexVectorItems(deps, [item('2')], ctx);
    expect(await resolveVectorSearchCollection(deps, ctx)).toBe(active);

    const report = await reindexVectorItems(
      deps,
      { items: [item('1'), item('1'), item('2')] },
      ctx,
    );
    expect(report.indexed).toBe(2);
    expect(await resolveVectorSearchCollection(deps, ctx)).toBe(
      report.collection,
    );
    expect(report.collection).not.toBe(active);
  });
});

describe('ingesta', () => {
  it('aísla el fallo de un documento y acepta iteradores síncronos', async () => {
    const graph = createKnowledgeGraph({ limits: { maxPropertyLength: 20 } });
    const report = await graph.ingest(
      new Set([
        { content: 'x', origin: { uri: `mem://${'x'.repeat(40)}` } },
        { content: 'y', origin: { uri: 'mem://ok' } },
      ]),
    );
    expect(report).toMatchObject({ failed: 1, ingested: 1 });
  });
});
