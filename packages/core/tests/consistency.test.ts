import {
  createDeterministicEmbeddingProvider,
  type GraphStorageProvider,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import {
  createInMemoryGraphStorage,
  createInMemoryVectorStorage,
} from '@caeher/knowledge-graph-memory-engine';
import { describe, expect, it } from 'vitest';

import {
  copyGraph,
  copyVectors,
  createKnowledgeGraph,
  type CopyGraphCheckpoint,
  type CopyVectorsCheckpoint,
  type KnowledgeGraph,
} from '../src/index.js';
import {
  addPendingVectors,
  loadVectorJournal,
  MAX_PENDING_VECTOR_IDS,
  recordPendingVectors,
} from '../src/consistency/vector-journal.js';

const WORKSPACE = 'consistency';

function setup() {
  const storage = createInMemoryGraphStorage();
  const inner = createInMemoryVectorStorage();
  const outage = { down: false };
  const guard = (): void => {
    if (outage.down) {
      throw new Error('vector storage is down');
    }
  };
  const vectors: VectorStorageProvider = {
    ...inner,
    async upsert(...args) {
      guard();
      return inner.upsert(...args);
    },
    async delete(...args) {
      guard();
      return inner.delete(...args);
    },
  };
  let embeddingCalls = 0;
  const open = (): KnowledgeGraph =>
    createKnowledgeGraph({
      workspace: WORKSPACE,
      providers: {
        storage,
        vectors,
        embedding: createDeterministicEmbeddingProvider({
          space: { model: 'demo', dimensions: 8, normalization: 'l2' },
          onEmbedCall: () => {
            embeddingCalls += 1;
          },
        }),
      },
    });
  return {
    open,
    storage,
    vectors,
    outage,
    embeddingCalls: () => embeddingCalls,
  };
}

async function ingest(graph: KnowledgeGraph, id: string, content: string) {
  await graph.ingest({ id, type: 'text', content });
}

describe('verify y repair', () => {
  it('repara lo que no se pudo escribir a partir del grafo', async () => {
    const env = setup();
    const graph = env.open();
    await graph.initialize();
    await ingest(graph, 'a', 'alfa');
    env.outage.down = true;
    await graph.build();

    const broken = await graph.verify();
    expect(broken).toMatchObject({ ok: false, checkedNodes: 1, pending: 1 });
    expect(broken.missing).toHaveLength(1);

    env.outage.down = false;
    const calls = env.embeddingCalls();
    expect(await graph.repair()).toMatchObject({ indexed: 1, deleted: 0 });
    expect(env.embeddingCalls()).toBe(calls);
    expect(await graph.verify()).toMatchObject({ ok: true, pending: 0 });
  });

  it('conserva la anotación al reiniciar y la resuelve en la siguiente construcción', async () => {
    const env = setup();
    const first = env.open();
    await first.initialize();
    await ingest(first, 'a', 'alfa');
    env.outage.down = true;
    await first.build();

    env.outage.down = false;
    const second = env.open();
    await second.initialize();
    expect((await second.verify()).pending).toBe(1);
    await second.build();
    expect(await second.verify()).toMatchObject({ ok: true, pending: 0 });
  });

  it('borrar un nodo no falla si los vectores no responden y queda anotado', async () => {
    const env = setup();
    const graph = env.open();
    await graph.initialize();
    await ingest(graph, 'a', 'alfa');
    await graph.build();
    const { nodes } = await graph.snapshot();
    const chunk = nodes.find((node) => node.type === 'chunk')!;

    env.outage.down = true;
    expect(await graph.nodes.remove(chunk.id)).toBe(true);
    const broken = await graph.verify();
    expect(broken.surplus.map((item) => item.id)).toEqual([chunk.id]);
    expect(broken.pending).toBe(1);

    env.outage.down = false;
    expect(await graph.repair()).toMatchObject({ indexed: 0, deleted: 1 });
    expect(await graph.verify()).toMatchObject({ ok: true, pending: 0 });
  });

  it('detecta vectores calculados con otro texto', async () => {
    const env = setup();
    const graph = env.open();
    await graph.initialize();
    await ingest(graph, 'a', 'alfa');
    await graph.build();
    const { nodes } = await graph.snapshot();
    const chunk = nodes.find((node) => node.type === 'chunk')!;
    await graph.nodes.update(chunk.id, { content: 'editado a mano' });
    expect((await graph.verify()).stale).toEqual([chunk.id]);
    await graph.repair();
    expect((await graph.verify()).ok).toBe(true);
  });

  it('un proceso nuevo encuentra la colección activa sin caché', async () => {
    const env = setup();
    const first = env.open();
    await first.initialize();
    await ingest(first, 'a', 'alfa');
    await first.build();
    const second = env.open();
    await second.initialize();
    expect(await second.vectors.resolveActiveCollection()).toBe(
      await first.vectors.resolveActiveCollection(),
    );
  });

  it('no exporta el registro interno', async () => {
    const env = setup();
    const graph = env.open();
    await graph.initialize();
    await ingest(graph, 'a', 'alfa');
    await graph.build();
    expect((await graph.snapshot()).metadata.properties).toEqual({});
  });
});

describe('registro de vectores pendientes', () => {
  it('no pierde anotaciones simultáneas', async () => {
    const storage = createInMemoryGraphStorage();
    const ctx = createKnowledgeGraph({
      workspace: WORKSPACE,
    }).createProcessingContext();
    await Promise.all(
      ['a', 'b', 'c'].map((id) => recordPendingVectors(storage, [id], ctx)),
    );
    expect((await loadVectorJournal(storage, ctx)).pending).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('pide una revisión completa en lugar de crecer sin límite', () => {
    const ids = Array.from({ length: MAX_PENDING_VECTOR_IDS + 1 }, (_, index) =>
      String(index),
    );
    expect(addPendingVectors({ pending: [] }, ids).pending).toBe('all');
  });
});

describe('copyGraph y copyVectors', () => {
  it('reanudan una copia interrumpida sin repetir lotes', async () => {
    const env = setup();
    const graph = env.open();
    await graph.initialize();
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      await ingest(graph, id, `texto ${id}`);
    }
    await graph.build();

    const storage = createInMemoryGraphStorage();
    const vectors = createInMemoryVectorStorage();
    let written = 0;
    const counting: GraphStorageProvider = {
      ...storage,
      async upsertNodes(nodes, ctx) {
        written += nodes.length;
        return storage.upsertNodes(nodes, ctx);
      },
    };
    const interrupt = <T>(after: number) => {
      const state: { last: T | undefined; seen: number } = {
        last: undefined,
        seen: 0,
      };
      return {
        state,
        onCheckpoint(checkpoint: T): void {
          state.last = JSON.parse(JSON.stringify(checkpoint)) as T;
          state.seen += 1;
          if (state.seen === after) {
            throw new Error('interrupted');
          }
        },
      };
    };

    const graphRun = interrupt<CopyGraphCheckpoint>(2);
    const graphCopy = {
      source: env.storage,
      target: counting,
      workspace: WORKSPACE,
      batchSize: 2,
    };
    await expect(
      copyGraph({ ...graphCopy, onCheckpoint: graphRun.onCheckpoint }),
    ).rejects.toThrow('interrupted');
    const copied = await copyGraph({
      ...graphCopy,
      resumeFrom: graphRun.state.last,
    });

    const vectorRun = interrupt<CopyVectorsCheckpoint>(1);
    const vectorCopy = {
      source: env.vectors,
      target: vectors,
      workspace: WORKSPACE,
      batchSize: 2,
    };
    await expect(
      copyVectors({ ...vectorCopy, onCheckpoint: vectorRun.onCheckpoint }),
    ).rejects.toThrow('interrupted');
    const copiedVectors = await copyVectors({
      ...vectorCopy,
      resumeFrom: vectorRun.state.last,
    });

    const original = await graph.snapshot();
    expect(copied).toMatchObject({
      nodes: original.nodes.length,
      edges: original.edges.length,
      documents: 5,
    });
    expect(written).toBe(original.nodes.length);
    expect(Object.values(copiedVectors)).toEqual([5]);

    const target = createKnowledgeGraph({
      workspace: WORKSPACE,
      providers: { storage, vectors },
    });
    await target.initialize();
    expect(await target.snapshot()).toEqual(original);
    expect(await target.verify()).toMatchObject({ ok: true, checkedNodes: 5 });
  });
});
