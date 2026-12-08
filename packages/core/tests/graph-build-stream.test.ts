import { setTimeout as delay } from 'node:timers/promises';

import type {
  GraphStorageProvider,
  IngestDocumentInput,
  RelationshipProvider,
} from '@caeher/knowledge-graph-contracts';
import { createInMemoryGraphStorage } from '@caeher/knowledge-graph-memory-engine';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createKnowledgeGraph,
  type CreateKnowledgeGraphOptions,
  type KnowledgeGraph,
} from '../src/index.js';
import { createDictionaryEntityProvider } from './helpers/dictionary-entity-provider.js';

const TERMS = ['Laravel', 'PHP', 'Eloquent', 'Symfony'];

const entities = () =>
  createDictionaryEntityProvider(
    TERMS.map((canonical) => ({
      canonical,
      type: 'technology',
      terms: [canonical],
    })),
  );

const note = (index: number, extra = ''): IngestDocumentInput => ({
  content: `Nota ${String(index)} sobre ${TERMS[index % 4]!} y ${TERMS[(index + 1) % 4]!}.${extra}`,
  origin: { uri: `nota:${String(index)}` },
});

const notes = (count: number) =>
  Array.from({ length: count }, (_, index) => note(index));

const create = (
  storage: GraphStorageProvider = createInMemoryGraphStorage(),
  options: CreateKnowledgeGraphOptions = {},
): KnowledgeGraph =>
  createKnowledgeGraph({
    ...options,
    providers: { storage, entity: entities(), ...options.providers },
  });

/** Contenido del grafo sin fechas ni orden. */
async function content(graph: KnowledgeGraph) {
  const { nodes, edges } = await graph.snapshot();
  const strip = <T extends { readonly id: string }>(items: readonly T[]) =>
    [...items]
      .sort((left, right) => (left.id < right.id ? -1 : 1))
      .map((item) => ({
        ...item,
        createdAt: '',
        updatedAt: '',
        provenance: (
          (item as { provenance?: readonly unknown[] }).provenance ?? []
        )
          .map((entry) =>
            JSON.stringify({ ...(entry as object), extractedAt: '' }),
          )
          .sort(),
      }));
  return { nodes: strip(nodes), edges: strip(edges) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('graph.buildStream', () => {
  it('produce el mismo grafo que build', async () => {
    await using whole = create();
    await whole.ingest(notes(20));
    await whole.build();
    await using streamed = create();
    const report = await streamed.buildStream({
      input: notes(20),
      batchSize: 3,
    });
    expect(report).toMatchObject({
      status: 'completed',
      batches: 7,
      built: 20,
      failed: 0,
    });
    expect(await content(streamed)).toEqual(await content(whole));
  });

  it('con un almacenamiento lento frena la lectura y acota la memoria', async () => {
    const storage = createInMemoryGraphStorage();
    const upsertNodes = storage.upsertNodes.bind(storage);
    vi.spyOn(storage, 'upsertNodes').mockImplementation(async (...args) => {
      await delay(2);
      await upsertNodes(...args);
    });
    await using graph = create(storage);
    const total = 400;
    let read = 0;
    let built = 0;
    let ahead = 0;
    async function* source() {
      for (let index = 0; index < total; index += 1) {
        read += 1;
        ahead = Math.max(ahead, read - built);
        yield note(index);
      }
    }
    const report = await graph.buildStream({
      input: source(),
      batchSize: 4,
      concurrency: 2,
      onBatch: ({ documentIds }) => {
        built += documentIds.length;
      },
    });
    expect(report.built).toBe(total);
    // Dos lotes en curso y uno terminado que aún no se ha notificado.
    expect(ahead).toBeLessThanOrEqual(13);
    // Los documentos nuevos no recorren lo ya construido.
    const iterate = vi.spyOn(storage, 'iterateNodes');
    await graph.buildStream({ input: [note(total)] });
    expect(iterate).not.toHaveBeenCalled();
  });

  it('retoma una ejecución interrumpida sin repetir lo terminado', async () => {
    const storage = createInMemoryGraphStorage();
    const controller = new AbortController();
    await using graph = create(storage);
    await graph.ingest(notes(12));
    const done = new Set<string>();
    const first = await graph.buildStream({
      batchSize: 2,
      concurrency: 1,
      signal: controller.signal,
      onBatch: ({ documentIds }) => {
        documentIds.forEach((id) => done.add(id));
        if (done.size === 4) {
          controller.abort();
        }
      },
    });
    expect(first.status).toBe('cancelled');

    // Otro proceso sobre el mismo almacenamiento.
    await using resumed = create(storage);
    const repeated: string[] = [];
    const second = await resumed.buildStream({
      batchSize: 2,
      onBatch: ({ documentIds }) => {
        repeated.push(...documentIds.filter((id) => done.has(id)));
      },
    });
    expect(second.status).toBe('completed');
    expect(repeated).toEqual([]);
    expect(second.unchanged).toBeGreaterThanOrEqual(4);
    expect(second.unchanged + second.built).toBe(12);

    await using whole = create();
    await whole.ingest(notes(12));
    await whole.build();
    expect(await content(resumed)).toEqual(await content(whole));
    expect(await resumed.buildStream()).toMatchObject({
      built: 0,
      unchanged: 12,
    });
    expect((await resumed.buildStream({ revision: '2' })).built).toBe(12);
  });

  it('tras un fallo a mitad de una escritura retira lo que quedó', async () => {
    const storage = createInMemoryGraphStorage();
    await using graph = create(storage);
    vi.spyOn(storage, 'upsertEdges').mockRejectedValueOnce(new Error('disk'));
    const failed = await graph.buildStream({ input: [note(0)] });
    expect(failed).toMatchObject({ status: 'failed', built: 0, failed: 1 });
    expect(failed.errors[0]?.message).toContain('disk');

    const changed = { ...note(0), content: 'Solo Symfony.' };
    await graph.buildStream({ input: [changed] });
    await using whole = create();
    await whole.ingest([changed]);
    await whole.build();
    expect(await content(graph)).toEqual(await content(whole));
  });

  it('sustituye la evidencia de un documento que cambia', async () => {
    await using graph = create();
    await graph.buildStream({ input: notes(4) });
    const changed = { ...note(0), content: 'Solo Symfony.' };
    const report = await graph.buildStream({
      input: [changed, ...notes(4).slice(1)],
    });
    expect(report).toMatchObject({ built: 1, unchanged: 3 });
    await using whole = create();
    await whole.ingest([changed, ...notes(4).slice(1)]);
    await whole.build();
    expect(await content(graph)).toEqual(await content(whole));
  });

  it('exige aceptar los resultados parciales entre documentos', async () => {
    const extract = vi.fn(async () => ({ mentions: [], warnings: [] }));
    const relationship = {
      name: 'corpus',
      version: '1.0.0',
      kind: 'relationship',
      capabilities: [],
      execution: 'local',
      scope: 'corpus',
      extract,
      extractMany: extract,
    } as unknown as RelationshipProvider;
    await using graph = create(undefined, { providers: { relationship } });
    await expect(graph.buildStream({ input: notes(1) })).rejects.toThrow(
      /corpus-relationships.*graph\.build\(\)/,
    );
    await using pruned = create(undefined, {
      pipeline: { relationships: { pruning: { maxPerNode: 2 } } },
    });
    await expect(pruned.buildStream({ input: notes(1) })).rejects.toThrow(
      /pruning/,
    );
    expect(
      await pruned.buildStream({ input: notes(1), crossDocument: 'batch' }),
    ).toMatchObject({ status: 'completed' });
  });
});

describe('graph.partitions', () => {
  async function chain(graph: KnowledgeGraph, prefix: string, length: number) {
    const ids = Array.from({ length }, (_, index) => `${prefix}${index}`);
    await graph.nodes.addMany(
      ids.map((id) => ({ id, type: 'concept', label: id })),
    );
    await graph.edges.addMany(
      ids.slice(1).map((target, index) => ({
        source: ids[index]!,
        target,
        type: 'RELATED_TO',
      })),
    );
  }

  async function collect(
    graph: KnowledgeGraph,
    options?: Parameters<KnowledgeGraph['partitions']>[0],
  ) {
    const parts = [];
    for await (const part of graph.partitions(options)) {
      parts.push(part);
    }
    return parts;
  }

  it('entrega cada componente y divide las grandes', async () => {
    await using graph = createKnowledgeGraph();
    await chain(graph, 'a', 3);
    await chain(graph, 'b', 10);
    await chain(graph, 'c', 1);
    const whole = await collect(graph);
    expect(
      whole.map(({ id, nodes, edges, complete }) => [
        id,
        nodes.length,
        edges.length,
        complete,
      ]),
    ).toEqual([
      ['a0', 3, 2, true],
      ['b0', 10, 9, true],
      ['c0', 1, 0, true],
    ]);
    const split = await collect(graph, { maxNodes: 4 });
    expect(split.map(({ complete }) => complete)).toEqual([
      true,
      false,
      false,
      false,
      true,
    ]);
    const ids = split.flatMap(({ nodes }) => nodes.map(({ id }) => id));
    expect(ids).toHaveLength(14);
    expect(new Set(ids).size).toBe(14);
  });

  it('usa las comunidades hoja', async () => {
    const storage = createInMemoryGraphStorage();
    await using graph = create(storage);
    await chain(graph, 'a', 4);
    await storage.upsertCommunities(
      [
        { id: 'root', memberNodeIds: ['a0', 'a1', 'a2', 'a3'] },
        {
          id: 'left',
          memberNodeIds: ['a0', 'a1'],
          properties: { parentId: 'root' },
        },
        {
          id: 'right',
          memberNodeIds: ['a2', 'a3'],
          properties: { parentId: 'root' },
        },
      ],
      graph.createProcessingContext(),
    );
    const parts = await collect(graph, { by: 'community' });
    expect(parts.map(({ id, edges }) => [id, edges.length]).sort()).toEqual([
      ['left', 1],
      ['right', 1],
    ]);
  });

  it('las operaciones sobre el grafo completo respetan el límite', async () => {
    await using graph = createKnowledgeGraph({
      limits: { maxGraphElements: 5 },
    });
    await chain(graph, 'a', 4);
    const tooLarge = /maxGraphElements \(5\).*partitions/;
    await expect(graph.snapshot()).rejects.toThrow(tooLarge);
    await expect(graph.export()).rejects.toThrow(tooLarge);
    await chain(graph, 'b', 2);
    await expect(graph.query().execute()).rejects.toThrow(tooLarge);
    expect(
      (
        await graph
          .query()
          .nodes({ ids: ['a0'] })
          .execute()
      ).nodes,
    ).toHaveLength(1);
  });
});
