import {
  compareIds,
  KnowledgeGraphUnsupportedCapabilityError,
  supports,
} from '@caeher/knowledge-graph-contracts';
import {
  normalizeEdgeInput,
  normalizeNodeInput,
  type GraphNode,
} from '@caeher/knowledge-graph-graph-model';

import { expect } from '../expect.js';
import { requires, rule, skip, type KindSpec } from '../rule.js';

const node = (id: string): GraphNode =>
  normalizeNodeInput({ id, type: 'entity', label: id });

export const graphStorageSpec: KindSpec<'graph-storage'> = {
  operation: async ({ provider }, ctx) => {
    await provider.upsertNodes([node('operation')], ctx);
    return provider.getNodes(['operation'], ctx);
  },
  rules: [
    rule(
      'workspace-isolation',
      'aisla datos entre espacios de trabajo',
      async ({ provider, workspaceA, workspaceB }) => {
        const node = normalizeNodeInput({
          id: 'n-isolation',
          type: 'entity',
          label: 'A',
        });
        await provider.upsertNodes([node], workspaceA);
        const [missing] = await provider.getNodes(['n-isolation'], workspaceB);
        expect(missing).toBeUndefined();
        expect(await provider.countNodes(undefined, workspaceB)).toBe(0);
        expect(await provider.countNodes(undefined, workspaceA)).toBe(1);
      },
    ),
    rule(
      'idempotent-upsert',
      'mantiene upsert idempotente de nodos y aristas',
      async ({ provider, workspaceA }) => {
        const node = normalizeNodeInput({
          id: 'n-idem',
          type: 'entity',
          label: 'first',
          properties: { gen: 1 },
        });
        await provider.upsertNodes([node], workspaceA);
        await provider.upsertNodes(
          [
            normalizeNodeInput({
              id: 'n-idem',
              type: 'entity',
              label: 'second',
              properties: { gen: 2 },
            }),
          ],
          workspaceA,
        );
        const [stored] = await provider.getNodes(['n-idem'], workspaceA);
        expect(stored?.label).toBe('second');
        expect(stored?.properties.gen).toBe(2);

        const edge = normalizeEdgeInput({
          id: 'e-idem',
          source: 'n-idem',
          target: 'n-idem',
          type: 'self',
          weight: 1,
        });
        await provider.upsertEdges([edge], workspaceA);
        await provider.upsertEdges(
          [
            normalizeEdgeInput({
              id: 'e-idem',
              source: 'n-idem',
              target: 'n-idem',
              type: 'self',
              weight: 9,
            }),
          ],
          workspaceA,
        );
        const [storedEdge] = await provider.getEdges(['e-idem'], workspaceA);
        expect(storedEdge?.weight).toBe(9);
      },
    ),
    rule(
      'multigraph',
      'admite multigrafos con varias aristas entre los mismos extremos',
      async ({ provider, workspaceA }) => {
        const left = normalizeNodeInput({
          id: 'n-left',
          type: 'entity',
          label: 'L',
        });
        const right = normalizeNodeInput({
          id: 'n-right',
          type: 'entity',
          label: 'R',
        });
        await provider.upsertNodes([left, right], workspaceA);
        const first = normalizeEdgeInput({
          id: 'e-multi-1',
          source: 'n-left',
          target: 'n-right',
          type: 'related',
        });
        const second = normalizeEdgeInput({
          id: 'e-multi-2',
          source: 'n-left',
          target: 'n-right',
          type: 'related',
        });
        await provider.upsertEdges([first, second], workspaceA);
        expect(await provider.countEdges(undefined, workspaceA)).toBe(2);
        const neighbors = await provider.getNeighbors(
          { nodeIds: ['n-left'], direction: 'out', includeNodes: true },
          workspaceA,
        );
        expect(neighbors.edges).toHaveLength(2);
      },
    ),
    rule(
      'undirected-neighbors',
      'expone vecinos en aristas no dirigidas en ambos sentidos',
      async ({ provider, workspaceA }) => {
        const a = normalizeNodeInput({ id: 'n-a', type: 'entity', label: 'A' });
        const b = normalizeNodeInput({ id: 'n-b', type: 'entity', label: 'B' });
        await provider.upsertNodes([a, b], workspaceA);
        await provider.upsertEdges(
          [
            normalizeEdgeInput({
              id: 'e-undirected',
              source: 'n-a',
              target: 'n-b',
              type: 'knows',
              directed: false,
            }),
          ],
          workspaceA,
        );
        const fromA = await provider.getNeighbors(
          { nodeIds: ['n-a'], direction: 'both' },
          workspaceA,
        );
        const fromB = await provider.getNeighbors(
          { nodeIds: ['n-b'], direction: 'both' },
          workspaceA,
        );
        expect(fromA.edges).toHaveLength(1);
        expect(fromB.edges).toHaveLength(1);
      },
    ),
    rule(
      'stable-pagination',
      'aplica paginación estable por cursor',
      async ({ provider, workspaceA }) => {
        const nodes = Array.from({ length: 5 }, (_, index) =>
          normalizeNodeInput({
            id: `n-page-${String(index)}`,
            type: 'entity',
            label: `N${String(index)}`,
          }),
        );
        await provider.upsertNodes(nodes, workspaceA);
        const first = await provider.listNodes({ limit: 2 }, workspaceA);
        expect(first.items).toHaveLength(2);
        expect(first.nextCursor).toBeDefined();
        const second = await provider.listNodes(
          { limit: 2, cursor: first.nextCursor },
          workspaceA,
        );
        const third = await provider.listNodes(
          { limit: 2, cursor: second.nextCursor },
          workspaceA,
        );
        const ids = [...first.items, ...second.items, ...third.items].map(
          (node) => node.id,
        );
        expect(new Set(ids).size).toBe(5);
        expect(ids).toEqual([...ids].sort(compareIds));
      },
    ),
    rule(
      'id-order',
      'pagina sin omitir identificadores con mayúsculas o acentos',
      async ({ provider, workspaceA }) => {
        const expected = ['Z', 'a', 'B', 'é', '_', '1'].map(
          (id) => `mix-${id}`,
        );
        await provider.upsertNodes(
          expected.map((id) =>
            normalizeNodeInput({ id, type: 'entity', label: id }),
          ),
          workspaceA,
        );
        const ids: string[] = [];
        let cursor: string | undefined;
        do {
          const page = await provider.listNodes(
            { limit: 1, cursor },
            workspaceA,
          );
          ids.push(...page.items.map((node) => node.id));
          cursor = page.nextCursor;
        } while (cursor !== undefined && ids.length <= expected.length);
        expect(ids).toEqual([...expected].sort(compareIds));
      },
    ),
    rule(
      'iteration',
      'recorre nodos con iterador asíncrono',
      async ({ provider, workspaceA }) => {
        await provider.upsertNodes(
          [
            normalizeNodeInput({ id: 'n-it-1', type: 'entity', label: '1' }),
            normalizeNodeInput({ id: 'n-it-2', type: 'entity', label: '2' }),
          ],
          workspaceA,
        );
        const collected: string[] = [];
        for await (const node of provider.iterateNodes(
          { limit: 10 },
          workspaceA,
        )) {
          collected.push(node.id);
        }
        expect([...collected].sort(compareIds)).toEqual(['n-it-1', 'n-it-2']);
      },
    ),
    rule(
      'cascade-delete',
      'elimina aristas incidentes cuando está declarada',
      async ({ provider, workspaceA }) => {
        requires(provider, 'cascade-delete');
        await provider.upsertNodes(
          [
            normalizeNodeInput({ id: 'n-c1', type: 'entity', label: '1' }),
            normalizeNodeInput({ id: 'n-c2', type: 'entity', label: '2' }),
          ],
          workspaceA,
        );
        await provider.upsertEdges(
          [
            normalizeEdgeInput({
              id: 'e-cascade',
              source: 'n-c1',
              target: 'n-c2',
              type: 'link',
            }),
          ],
          workspaceA,
        );
        await provider.deleteNodes(['n-c1'], { cascade: true }, workspaceA);
        expect(await provider.countEdges(undefined, workspaceA)).toBe(0);
        expect(await provider.countNodes(undefined, workspaceA)).toBe(1);
      },
    ),
    rule(
      'transaction-rollback',
      'revierte cambios cuando la transacción hace rollback',
      async ({ provider, workspaceA }) => {
        requires(provider, 'transactions');
        await provider.upsertNodes(
          [normalizeNodeInput({ id: 'n-tx', type: 'entity', label: 'base' })],
          workspaceA,
        );
        const tx = await provider.beginTransaction(undefined, workspaceA);
        await provider.upsertNodes(
          [
            normalizeNodeInput({
              id: 'n-tx',
              type: 'entity',
              label: 'mutated',
            }),
          ],
          workspaceA,
        );
        await tx.rollback();
        const [node] = await provider.getNodes(['n-tx'], workspaceA);
        expect(node?.label).toBe('base');
      },
    ),
    rule(
      'transaction-commit',
      'confirma cambios al hacer commit',
      async ({ provider, workspaceA }) => {
        requires(provider, 'transactions');
        const tx = await provider.beginTransaction(undefined, workspaceA);
        await provider.upsertNodes(
          [normalizeNodeInput({ id: 'n-commit', type: 'entity', label: 'ok' })],
          workspaceA,
        );
        await tx.commit();
        const [node] = await provider.getNodes(['n-commit'], workspaceA);
        expect(node?.label).toBe('ok');
      },
    ),
    rule(
      'read-your-writes',
      'lee tus propias escrituras inmediatamente',
      async ({ provider, workspaceA }) => {
        requires(provider, 'strong-consistency');
        await provider.upsertNodes(
          [
            normalizeNodeInput({
              id: 'n-ryw',
              type: 'entity',
              label: 'visible',
            }),
          ],
          workspaceA,
        );
        const count = await provider.countNodes(undefined, workspaceA);
        expect(count).toBe(1);
        const [node] = await provider.getNodes(['n-ryw'], workspaceA);
        expect(node?.label).toBe('visible');
      },
    ),
    rule(
      'text-search',
      'encuentra nodos por contenido textual',
      async ({ provider, workspaceA }) => {
        requires(provider, 'full-text-search');
        await provider.upsertNodes(
          [
            normalizeNodeInput({
              id: 'n-doc',
              type: 'document',
              label: 'Doc',
              content: 'el veloz murciélago hindú',
            }),
          ],
          workspaceA,
        );
        const page = await provider.searchText(
          { query: 'murciélago', limit: 10 },
          workspaceA,
        );
        expect(page.items.some((node) => node.id === 'n-doc')).toBe(true);
      },
    ),
    rule(
      'traversal',
      'recorre subgrafos en pasos ordenados',
      async ({ provider, workspaceA }) => {
        requires(provider, 'native-traversal');
        await provider.upsertNodes(
          [
            normalizeNodeInput({ id: 'n-tr-0', type: 'entity', label: '0' }),
            normalizeNodeInput({ id: 'n-tr-1', type: 'entity', label: '1' }),
          ],
          workspaceA,
        );
        await provider.upsertEdges(
          [
            normalizeEdgeInput({
              id: 'e-tr',
              source: 'n-tr-0',
              target: 'n-tr-1',
              type: 'next',
            }),
          ],
          workspaceA,
        );
        const steps = [];
        for await (const step of provider.traverse(
          { startNodeIds: ['n-tr-0'], maxDepth: 2, maxSteps: 10 },
          workspaceA,
        )) {
          steps.push(step);
        }
        expect(steps.some((step) => step.kind === 'edge')).toBe(true);
        expect(steps.some((step) => step.kind === 'node')).toBe(true);
      },
    ),
    rule(
      'metadata',
      'persiste metadatos del grafo, documentos, comunidades y métricas',
      async ({ provider, workspaceA }) => {
        await provider.upsertGraphMetadata(
          { title: 'Grafo de prueba', properties: { env: 'test' } },
          workspaceA,
        );
        const metadata = await provider.getGraphMetadata(workspaceA);
        expect(metadata?.title).toBe('Grafo de prueba');

        await provider.upsertDocumentMetadata(
          [
            {
              documentId: 'doc-1',
              title: 'Manual',
              properties: { lang: 'es' },
            },
          ],
          workspaceA,
        );
        const [doc] = await provider.getDocumentMetadata(['doc-1'], workspaceA);
        expect(doc?.title).toBe('Manual');

        await provider.upsertNodes(
          [normalizeNodeInput({ id: 'n-com', type: 'entity', label: 'C' })],
          workspaceA,
        );
        await provider.upsertCommunities(
          [
            {
              id: 'comm-1',
              memberNodeIds: ['n-com'],
              properties: { algo: 'louvain' },
            },
          ],
          workspaceA,
        );
        const metrics = await provider.getMetrics(workspaceA);
        expect(metrics.nodeCount).toBeGreaterThanOrEqual(1);
        expect(metrics.communityCount).toBeGreaterThanOrEqual(1);
        expect(metrics.documentCount).toBeGreaterThanOrEqual(1);
      },
    ),
    rule(
      'missing-ids',
      'getNodes responde en el orden pedido, con undefined donde falta',
      async ({ provider, workspaceA }) => {
        await provider.upsertNodes([node('a'), node('b')], workspaceA);
        const found = await provider.getNodes(
          ['b', 'missing', 'a'],
          workspaceA,
        );
        expect(found.map((item) => item?.id)).toEqual(['b', undefined, 'a']);
      },
    ),
    rule(
      'batch',
      'guarda y recupera un lote grande completo',
      async ({ provider, workspaceA }) => {
        const nodes = Array.from({ length: 300 }, (_, index) =>
          node(`batch-${String(index).padStart(3, '0')}`),
        );
        await provider.upsertNodes(nodes, workspaceA);
        expect(await provider.countNodes(undefined, workspaceA)).toBe(300);
        const stored = await provider.getNodes(
          nodes.map(({ id }) => id),
          workspaceA,
        );
        expect(stored.map((item) => item?.id)).toEqual(
          nodes.map(({ id }) => id),
        );
      },
    ),
    rule(
      'fidelity',
      'conserva propiedades anidadas, procedencia y contenido',
      async ({ provider, workspaceA }) => {
        const original = normalizeNodeInput({
          id: 'full',
          type: 'concept',
          label: 'Ñandú "comillas"',
          content: 'línea 1\nlínea 2',
          aliases: ['uno', 'dos'],
          properties: {
            nested: { list: [1, null, { deep: true }], empty: {} },
          },
          metadata: { score: 0.5 },
          provenance: [
            {
              origin: 'extracted',
              documentId: 'doc',
              textRange: { start: 1, end: 4 },
              confidence: 0.75,
            },
          ],
        });
        await provider.upsertNodes([original], workspaceA);
        const [stored] = await provider.getNodes(['full'], workspaceA);
        for (const key of [
          'label',
          'content',
          'aliases',
          'properties',
          'metadata',
          'provenance',
        ] as const) {
          expect(stored?.[key], key).toEqual(original[key]);
        }
      },
    ),
    rule(
      'undeclared-transactions',
      'sin la capacidad transactions, rechaza abrir una',
      async ({ provider, workspaceA }) => {
        if (supports(provider, 'transactions')) {
          skip('The provider declares "transactions".');
        }
        await expect(
          provider.beginTransaction(undefined, workspaceA),
        ).rejects.toBeInstanceOf(KnowledgeGraphUnsupportedCapabilityError);
      },
    ),
  ],
};
