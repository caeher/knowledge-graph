import { randomUUID } from 'node:crypto';

import {
  KnowledgeGraphProviderError,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import { copyGraph, copyVectors } from '@caeher/knowledge-graph';
import { describe, expect, inject, it } from 'vitest';

import {
  createCompatGraph,
  graphContent,
  ingestDocuments,
  runScenario,
  searchIds,
} from '../src/scenario.js';
import {
  CACHES,
  COMBINATIONS,
  GRAPH_STORAGES,
  isLocal,
  nameOf,
  OFFLINE_SERVERS,
  VECTOR_STORAGES,
  type Combination,
} from '../src/storages.js';

const servers = inject('servers');
const reachable = servers ?? OFFLINE_SERVERS;
const REFERENCE: Combination = {
  graph: 'memory',
  vectors: 'memory',
  cache: 'memory',
};

function open(
  combination: Combination,
  root: string,
  wrap = (vectors: VectorStorageProvider) => vectors,
) {
  return createCompatGraph({
    workspace: root,
    storage: GRAPH_STORAGES[combination.graph](reachable),
    vectors: wrap(VECTOR_STORAGES[combination.vectors](reachable)),
    cache: CACHES[combination.cache](reachable),
  });
}

/** Deja de aceptar escrituras mientras `down` sea verdadero. */
function withOutage(state: { down: boolean }) {
  return (inner: VectorStorageProvider): VectorStorageProvider => {
    const fail = (): void => {
      if (state.down) {
        throw new KnowledgeGraphProviderError('vector storage is down', {
          context: { provider: inner.name },
        });
      }
    };
    return new Proxy(inner, {
      get(target, property) {
        const value: unknown = Reflect.get(target, property, target);
        if (typeof value !== 'function') {
          return value;
        }
        return async (...args: unknown[]): Promise<unknown> => {
          if (property === 'upsert' || property === 'delete') {
            fail();
          }
          return Reflect.apply(value, target, args) as unknown;
        };
      },
    });
  };
}

describe('combinaciones de almacenamiento', () => {
  describe.each(COMBINATIONS.map((item) => [nameOf(item), item] as const))(
    '%s',
    (_name, combination) => {
      const skip = servers === null && !isLocal(combination);

      it.skipIf(skip)('produce el mismo grafo que en memoria', async () => {
        // El espacio de trabajo forma parte de los ids: la referencia usa el mismo.
        const root = `compat-${randomUUID()}`;
        const reference = open(REFERENCE, root);
        const { graph } = open(combination, root);
        await reference.graph.initialize();
        await graph.initialize();
        try {
          await runScenario(reference.graph);
          await runScenario(graph);
          expect(await graphContent(graph)).toEqual(
            await graphContent(reference.graph),
          );
          const text = 'Venus ya no enlaza a nadie.';
          expect(await searchIds(graph, text)).toEqual(
            await searchIds(reference.graph, text),
          );
          expect(await graph.verify()).toMatchObject({ ok: true, pending: 0 });
        } finally {
          await graph.dispose();
          await reference.graph.dispose();
        }
      });

      it.skipIf(skip)(
        'repara los vectores tras un fallo sin reprocesar documentos',
        async () => {
          const outage = { down: true };
          const { graph, embeddingCalls } = open(
            combination,
            `repair-${randomUUID()}`,
            withOutage(outage),
          );
          await graph.initialize();
          try {
            await ingestDocuments(graph);
            const report = await graph.build();
            expect(report.status, JSON.stringify(report.pipeline.errors)).toBe(
              'completed',
            );
            const before = await graphContent(graph);
            const broken = await graph.verify();
            expect(broken.ok).toBe(false);
            expect(broken.missing.length).toBe(broken.checkedNodes);
            expect(broken.pending).toBe(broken.checkedNodes);

            outage.down = false;
            const calls = embeddingCalls();
            const repaired = await graph.repair();
            expect(repaired.indexed).toBe(broken.missing.length);
            // Los embeddings se calcularon antes del fallo y siguen en la caché.
            expect(embeddingCalls()).toBe(calls);
            expect(await graph.verify()).toMatchObject({
              ok: true,
              pending: 0,
            });
            expect(await graphContent(graph)).toEqual(before);
          } finally {
            await graph.dispose();
          }
        },
      );
    },
  );
});

describe.skipIf(servers === null)('cambio de almacenamiento', () => {
  it.each([
    ['qdrant', 'pgvector'],
    ['pgvector', 'qdrant'],
  ] as const)('traslada de %s a %s sin recalcular embeddings', async (a, b) => {
    const root = `copy-${randomUUID()}`;
    const origin = open(
      { graph: 'postgres', vectors: a, cache: 'memory' },
      root,
    );
    const target = open({ graph: 'neo4j', vectors: b, cache: 'memory' }, root);
    await origin.graph.initialize();
    await target.graph.initialize();
    try {
      await runScenario(origin.graph);
      const pick = (graph: typeof origin.graph) => ({
        storage: graph.requireProvider('graph-storage') as ReturnType<
          typeof GRAPH_STORAGES.memory
        >,
        vectors: graph.requireProvider(
          'vector-storage',
        ) as VectorStorageProvider,
      });
      const from = pick(origin.graph);
      const to = pick(target.graph);
      await copyGraph({
        source: from.storage,
        target: to.storage,
        workspace: root,
        batchSize: 3,
      });
      await copyVectors({
        source: from.vectors,
        target: to.vectors,
        workspace: root,
        batchSize: 2,
      });
      expect(await graphContent(target.graph)).toEqual(
        await graphContent(origin.graph),
      );
      expect(await target.graph.verify()).toMatchObject({
        ok: true,
        pending: 0,
      });
      expect(await searchIds(target.graph, 'Dura 88 días.')).toEqual(
        await searchIds(origin.graph, 'Dura 88 días.'),
      );
      expect(target.embeddingCalls()).toBe(0);
    } finally {
      await origin.graph.dispose();
      await target.graph.dispose();
    }
  });
});
